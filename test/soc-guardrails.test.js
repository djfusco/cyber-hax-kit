// A case-for-case port of local-ai-cyberlab tests/test_security.py, run
// against labs/soc/guardrails.js (the browser port of security.py).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as sec from '../labs/soc/guardrails.js'

const ALLOWED = new Set(['cyberlab'])
const ok = (q) => sec.validateSpl(q, ALLOWED, 'cyberlab')
function rejected(q) {
  try {
    sec.validateSpl(q, ALLOWED, 'cyberlab')
  } catch (e) {
    assert.ok(e instanceof sec.SPLValidationError, String(e))
    return e.code
  }
  assert.fail(`accepted: ${q}`)
}

test('accepts read-only queries', () => {
  for (const q of [
    'index=cyberlab sourcetype=linux_secure action=failure | stats count by src | sort - count | head 5',
    'index="cyberlab" | head 1',
    'index::cyberlab | stats count',
    'index IN (cyberlab) | stats count',
    '| tstats count where index=cyberlab by sourcetype',
    '| makeresults | eval x=1',
    'index=cyberlab | eval a="|" | table a',
    'index=cyberlab "index=main | delete" | stats count',
    'index=cyberlab [search sourcetype=linux_secure action=failure | fields src] | stats count by src_ip',
    'index=cyberlab | stats latest(_time) as latest | where latest>0',
    'index=cyberlab | rex field=_raw "from (?<ip>[\\d.]+)" | stats count by ip',
    'index=cyberlab | transaction src maxspan=10m | table src duration',
    'search index=cyberlab | timechart span=1h count by sourcetype',
  ]) {
    const v = ok(q)
    assert.ok(v.spl.startsWith('search ') || v.spl.startsWith('|'), q)
    for (const i of v.indexes) assert.equal(i, 'cyberlab', q)
  }
})

test('auto-scopes the index', () => {
  const v = ok('sourcetype=linux_secure | stats count')
  assert.equal(v.autoScoped, true)
  assert.equal(v.spl, 'search index=cyberlab sourcetype=linux_secure | stats count')
})

test('rejects index escapes', () => {
  for (const [q, code] of [
    ['index=main | stats count', 'index_not_allowed'],
    ['index=_internal', 'index_not_allowed'],
    ['index=* | stats count', 'index_wildcard'],
    ['index=cyber* | stats count', 'index_wildcard'],
    ['index IN (cyberlab, main)', 'index_not_allowed'],
    ['index=(main) | stats count', 'index_invalid'],
    ['index=cyberlab | search index!=cyberlab', 'index_negation'],
    ['index=cyberlab [search index=main | fields src]', 'index_not_allowed'],
    ['index=cyberlab | append [search index=_audit]', 'index_not_allowed'],
    ['| tstats count by index', 'index_required'],
    ['| search sourcetype=x', 'index_required'],
  ]) assert.equal(rejected(q), code, q)
})

test('rejects dangerous commands', () => {
  for (const cmd of ['delete', 'collect index=cyberlab', 'outputlookup x.csv', 'outputcsv x', 'sendemail to=a@b.c', 'script python x',
    'map search="search index=main"', 'lookup users user', 'inputlookup x.csv', 'sendalert x', 'dump basefilename=x',
    'mcollect index=x', 'tscollect', 'loadjob 123', 'savedsearch foo', 'rest /services', 'run x']) {
    assert.equal(rejected(`index=cyberlab | ${cmd}`), 'command_prohibited', cmd)
  }
})

test('rejects dangerous generating commands', () => {
  for (const q of ['| rest /services/server/info', '| inputlookup passwords.csv', '| dbinspect index=cyberlab', '| loadjob x']) {
    assert.ok(['command_prohibited', 'command_not_allowed'].includes(rejected(q)), q)
  }
})

test('unknown commands fail closed', () => {
  assert.equal(rejected('index=cyberlab | frobnicate'), 'command_not_allowed')
  assert.equal(rejected('index=cyberlab | extract reload=true'), 'command_not_allowed')
})

test('rejects malformed queries and bypass attempts', () => {
  for (const [q, code] of [
    ['index=cyberlab earliest=0 | stats count', 'inline_time_modifier'],
    ['index=cyberlab latest=now', 'inline_time_modifier'],
    ['index=cyberlab _index_earliest=-10y', 'inline_time_modifier'],
    ['index=cyberlab [search earliest=-5y sourcetype=x | fields src]', 'inline_time_modifier'],
    ['index=cyberlab | `evil_macro`', 'macro_not_allowed'],
    ['index=cyberlab "unterminated', 'unterminated_quote'],
    ['index=cyberlab [search sourcetype=x', 'unbalanced_brackets'],
    ['index=cyberlab || stats count', 'empty_command'],
    ['index=cyberlab |', 'empty_command'],
    ['', 'empty_query'],
    ['index=cyberlab \x00', 'control_characters'],
    ['index=cyberlab ' + 'a'.repeat(5000), 'query_too_long'],
    ['index=cyberlab [search [search [search x]]]', 'subsearch_depth'],
  ]) assert.equal(rejected(q), code, JSON.stringify(q.slice(0, 60)))
})

test('a pipe inside quotes is not a command', () => {
  assert.deepEqual(ok('index=cyberlab "| delete" | stats count').commands, ['search', 'stats'])
})

test('too many commands', () => {
  assert.equal(rejected('index=cyberlab ' + '| head 1 '.repeat(30)), 'too_many_commands')
})

const NOW = new Date(Date.UTC(2026, 10, 28, 12, 30))
test('parses times', () => {
  for (const [v, expected] of [
    ['now', NOW],
    ['-24h', new Date(Date.UTC(2026, 10, 27, 12, 30))],
    ['-7d@d', new Date(Date.UTC(2026, 10, 21))],
    ['@d', new Date(Date.UTC(2026, 10, 28))],
    ['2026-11-20T00:00:00Z', new Date(Date.UTC(2026, 10, 20))],
    ['2026-11-20', new Date(Date.UTC(2026, 10, 20))],
    ['1795219200', new Date(Date.UTC(2026, 10, 21))],
  ]) assert.equal(sec.parseTime(v, NOW).getTime(), expected.getTime(), v)
})

test('rejects bad time ranges', () => {
  for (const [e, l, code] of [
    ['-500d', 'now', 'time_window_exceeded'],
    ['now', '-1d', 'invalid_time_range'],
    ['yesterday', 'now', 'invalid_time'],
    ['-1d; | delete', 'now', 'invalid_time'],
  ]) assert.throws(() => sec.resolveTimeRange(e, l, 400, NOW), (err) => err.code === code, `${e} ${l}`)
})

test('validate_name rejects and accepts', () => {
  for (const bad of ['linux_secure" | delete', 'a b', '', 'x'.repeat(101), '../etc', 'st`x`']) {
    assert.throws(() => sec.validateName(bad, 'sourcetype'), sec.SPLValidationError, bad)
  }
  assert.equal(sec.validateName('cyberlab:firewall', 'sourcetype'), 'cyberlab:firewall')
})

test('clamp_int', () => {
  for (const v of [0, 501, -1, true, '10', 1.5]) assert.throws(() => sec.clampInt(v, 1, 500, 'max_results'), sec.SPLValidationError, String(v))
})

test('sanitize_value truncates and strips control characters', () => {
  const s = sec.sanitizeValue('a\x00b\x1bc' + 'x'.repeat(50), 10)
  assert.ok(!s.includes('\x00') && !s.includes('\x1b') && s.includes('truncated'))
})
