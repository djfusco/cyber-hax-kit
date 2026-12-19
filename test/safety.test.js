// "No secrets / localhost only" in everything the Kit generates.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LAB_IDS } from '../src/kit.js'
import { buildSite } from '../src/build-site.js'
import { buildConfig, KEY_PLACEHOLDER, PLACEHOLDER } from '../src/build-config.js'
import { MACHINES } from './_helpers.js'

const SECRET_KEYS = ['SPLUNK_ADMIN_PASSWORD', 'SPLUNK_MCP_PASSWORD', 'SPLUNK_HEC_TOKEN', 'MCP_AUTH_TOKEN', 'WEBUI_SECRET_KEY', 'WEBUI_ADMIN_PASSWORD', 'OPENROUTER_API_KEY']
const SECRET_PATTERNS = [
  /sk-or-v1-[A-Za-z0-9]{8,}/, // OpenRouter
  /sk-(proj-)?[A-Za-z0-9]{20,}/, // OpenAI style
  /ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}/, // GitHub
  /\b[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/, // a real-looking v4 UUID (HEC tokens)
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
]

function everything(answers) {
  // both outputs: embedded pages (the default) and editable exercises
  // The site's own page ids (site.json items, made from each slug by
  // src/build-site.js itemId) can look like a v4 UUID: those exact ids are
  // left out before scanning, and nothing else is.
  const site = {}
  const ids = new Set()
  for (const embedsOnly of [true, false]) {
    const built = buildSite({ ...answers, embedsOnly }, { siteId: 'safety', now: 1 })
    for (const item of built.siteJson.items) ids.add(item.id)
    for (const [p, v] of Object.entries(built.files)) site[`${embedsOnly ? 'embeds' : 'exercises'}:${p}`] = v
  }
  const cfg = buildConfig(answers)
  const all = { ...site, ...(cfg ? cfg.files : {}) }
  const withoutIds = (v) => [...ids].reduce((t, id) => t.split(id).join('item-id'), v)
  return Object.fromEntries(Object.entries(all).filter(([, v]) => typeof v === 'string').map(([p, v]) => [withoutIds(p), withoutIds(v)]))
}

for (const [name, machine] of Object.entries(MACHINES)) {
  test(`${name}: nothing generated contains a secret`, () => {
    for (const [p, text] of Object.entries(everything({ ...machine, labs: LAB_IDS, docker: true }))) {
      for (const re of SECRET_PATTERNS) assert.ok(!re.test(text), `${p} matches ${re}`)
    }
  })

  test(`${name}: every service address is localhost only`, () => {
    for (const [p, text] of Object.entries(everything({ ...machine, labs: LAB_IDS, docker: true }))) {
      assert.ok(!text.includes('0.0.0.0'), `${p}: no 0.0.0.0`)
      for (const m of text.matchAll(/https?:\/\/([a-z0-9.-]+)(?::(\d+))?/gi)) {
        // Log extracts quote attacker addresses from the reserved documentation ranges (RFC 5737).
        const docRange = /^(192\.0\.2|198\.51\.100|203\.0\.113)\./.test(m[1])
        if (m[2] && !docRange) assert.ok(['localhost', '127.0.0.1', 'host.docker.internal'].includes(m[1]), `${p}: ${m[0]} with a port must be local`)
      }
      for (const m of text.matchAll(/"(\d+\.\d+\.\d+\.\d+:)?(\d+):(\d+)"/g)) assert.equal(m[1], '127.0.0.1:', `${p}: published port ${m[0]} is bound to 127.0.0.1`)
    }
  })
}

test('env.example has placeholders only for secrets, and the AI choice filled in', () => {
  for (const ai of ['openrouter', 'ollama']) {
    const env = buildConfig({ os: 'macos', memoryGb: 128, ai, labs: ['suspicious-account'], docker: true }).files['cyberlab-config/env.example']
    const vars = Object.fromEntries(env.split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1)]))
    for (const k of SECRET_KEYS) {
      assert.ok(k in vars, `${k} present`)
      assert.ok([PLACEHOLDER, KEY_PLACEHOLDER, ''].includes(vars[k]), `${ai}: ${k} is a placeholder, got "${vars[k]}"`)
    }
    assert.equal(vars.AI_PROVIDER, ai)
    assert.equal(vars.DEFAULT_MODEL, ai === 'openrouter' ? 'anthropic/claude-haiku-5.5' : 'qwen3-coder-next:q4_K_M')
    assert.notEqual(vars.DEFAULT_MODEL, 'openrouter/auto')
  }
})

test('config download exists only for Docker labs and never copies lab code', () => {
  assert.equal(buildConfig({ labs: ['dispatch-bin', 'crypto-basics'] }), null)
  assert.equal(buildConfig({ os: 'macos', memoryGb: 16, ai: 'openrouter', labs: ['suspicious-account'] }), null, 'the browser-only mission needs no config')
  const cfg = buildConfig({ os: 'macos', memoryGb: 16, ai: 'openrouter', labs: ['suspicious-account'], docker: true })
  assert.deepEqual(Object.keys(cfg.files).sort(), ['cyberlab-config/README.md', 'cyberlab-config/env.example', 'cyberlab-config/openwebui-model.json'])
  const all = Object.values(cfg.files).join('\n')
  assert.ok(!/^(import |def |FROM |services:)/m.test(all), 'no code, Dockerfiles or compose files')
  const model = JSON.parse(cfg.files['cyberlab-config/openwebui-model.json'])
  assert.equal(model.base_model_id, 'anthropic/claude-haiku-5.5')
  assert.ok(!JSON.stringify(model).includes('sk-'))
})

test('the AI is described as read-only and guardrails as code', () => {
  const html = Object.values(buildSite({ os: 'macos', memoryGb: 16, ai: 'openrouter', labs: ['suspicious-account'] }, { siteId: 's', now: 1 }).files).filter((v) => typeof v === 'string').join('\n')
  assert.match(html, /read-only/)
  assert.match(html, /security\.py/)
  assert.match(html, /verify the AI/i)
})
