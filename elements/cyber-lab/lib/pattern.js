// Command patterns for <cyber-lab-goal kind="command" pattern="...">.
//
// An author writes a regular expression; the learner's commands (from the
// tool's evidence, never their typed text) are tested against it. The
// pattern is in the page, so a learner can read it: it says how, not what.
//
// Safety: the pattern comes from page markup and the commands from another
// origin, so neither is trusted. JavaScript's own RegExp backtracks, and a
// pattern such as (a+)+$ can hang the page. So patterns never reach RegExp.
// They are compiled here into a small NFA and run with a Pike VM, which
// takes time linear in the input (input length times pattern states). On top:
// - a length cap (LIMITS.length) and a state cap (LIMITS.states);
// - nested quantifiers, such as (a+)+ or (a*)*, are refused outright, so
//   authors are told at once rather than finding out from a slow page;
// - only a known subset is accepted: literals, ., classes [...], \d \w \s
//   (and \D \W \S), \b \B, ^ $, groups (...) and (?:...), |, and the
//   quantifiers * + ? {n} {n,} {n,m} (lazy forms too, which make no
//   difference to a yes/no test). Back-references, look-arounds, named
//   groups, \p{...} and flags are refused: some of them have no
//   linear-time match.
// - matching is always case-insensitive, and runs on each command on its
//   own, so ^ and $ are the start and end of one command.
// Pure: no DOM, no RegExp on the pattern.

export const LIMITS = Object.freeze({
  length: 300, // characters in a pattern
  states: 2000, // NFA states after counted repeats are expanded
  repeat: 50, // the largest n or m in {n,m}
})

export class PatternError extends Error {
  constructor(code, at = -1) {
    super(code)
    this.code = code
    this.at = at
  }
}

// ---------------------------------------------------------------- parsing
//
// AST nodes:
//   { t: 'char', set }           one character from a set (see below)
//   { t: 'seq', items }          concatenation
//   { t: 'alt', items }          alternation
//   { t: 'rep', min, max, item } a quantifier (max = Infinity for none)
//   { t: 'assert', kind }        '^' '$' 'b' 'B'
//   { t: 'empty' }
// A set is { neg, ranges: [[lo, hi], ...], classes: ['d','w','s',...] },
// tested case-insensitively.

const isDigit = (c) => c >= 48 && c <= 57
const isWord = (c) => (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95
// JavaScript's \s
const SPACE = new Set([9, 10, 11, 12, 13, 32, 160, 5760, 8232, 8233, 8239, 8287, 12288, 65279])
const isSpace = (c) => SPACE.has(c) || (c >= 8192 && c <= 8202)
const CLASS = { d: isDigit, w: isWord, s: isSpace }
const lineEnd = (c) => c === 10 || c === 13 || c === 8232 || c === 8233

function inSet(set, c) {
  if (set.any) return !lineEnd(c)
  const test = (x) => {
    for (const [lo, hi] of set.ranges) if (x >= lo && x <= hi) return true
    for (const k of set.classes) {
      const fn = CLASS[k.toLowerCase()]
      if (fn && (k === k.toLowerCase() ? fn(x) : !fn(x))) return true
    }
    return false
  }
  const ch = String.fromCharCode(c)
  const lo = ch.toLowerCase().charCodeAt(0)
  const up = ch.toUpperCase().charCodeAt(0)
  const hit = test(c) || (lo !== c && test(lo)) || (up !== c && test(up))
  return set.neg ? !hit : hit
}

const SIMPLE_ESC = { t: 9, n: 10, r: 13, f: 12, v: 11, 0: 0 }
const HEX = /^[0-9a-fA-F]+$/

class Parser {
  constructor(src) {
    this.s = src
    this.i = 0
  }

  fail(code) {
    throw new PatternError(code, this.i)
  }

  peek() {
    return this.s[this.i]
  }

  eof() {
    return this.i >= this.s.length
  }

  parse() {
    const node = this.alt()
    if (!this.eof()) this.fail(this.peek() === ')' ? 'unbalanced' : 'syntax')
    return node
  }

  alt() {
    const items = [this.seq()]
    while (this.peek() === '|') {
      this.i++
      items.push(this.seq())
    }
    return items.length === 1 ? items[0] : { t: 'alt', items }
  }

  seq() {
    const items = []
    while (!this.eof() && this.peek() !== '|' && this.peek() !== ')') items.push(this.quantified())
    return items.length === 1 ? items[0] : items.length ? { t: 'seq', items } : { t: 'empty' }
  }

  quantified() {
    const atom = this.atom()
    const q = this.quantifier()
    if (!q) return atom
    if (atom.t === 'assert' || atom.t === 'empty') this.fail('quantified-assertion')
    if (hasQuantifier(atom)) this.fail('nested')
    if (this.peek() === '?') this.i++ // lazy: the same yes/no answer
    // a**, a{2}{3}, a*??: a quantifier with nothing to repeat
    const after = this.peek()
    if (after === '*' || after === '+' || after === '?' || (after === '{' && this.braceQuantifierAhead())) this.fail('nothing-to-repeat')
    return { t: 'rep', min: q.min, max: q.max, item: atom }
  }

  braceQuantifierAhead() {
    return /^\{\d+(,\d*)?\}/.test(this.s.slice(this.i))
  }

  quantifier() {
    const c = this.peek()
    if (c === '*') { this.i++; return { min: 0, max: Infinity } }
    if (c === '+') { this.i++; return { min: 1, max: Infinity } }
    if (c === '?') { this.i++; return { min: 0, max: 1 } }
    if (c === '{') {
      const m = /^\{(\d+)(,(\d*))?\}/.exec(this.s.slice(this.i))
      if (!m) return null // a literal "{", as JavaScript reads it
      const min = Number(m[1])
      const max = m[2] === undefined ? min : m[3] === '' ? Infinity : Number(m[3])
      if (min > LIMITS.repeat || (max !== Infinity && max > LIMITS.repeat)) this.fail('too-big')
      if (max < min) this.fail('syntax')
      this.i += m[0].length
      return { min, max }
    }
    return null
  }

  atom() {
    const c = this.peek()
    if (c === '(') return this.group()
    if (c === '[') return { t: 'char', set: this.klass() }
    if (c === '.') { this.i++; return { t: 'char', set: { any: true } } }
    if (c === '^') { this.i++; return { t: 'assert', kind: '^' } }
    if (c === '$') { this.i++; return { t: 'assert', kind: '$' } }
    if (c === '\\') return this.escape(false)
    if (c === '*' || c === '+' || c === '?') this.fail('nothing-to-repeat')
    if (c === ']' || c === '}') {
      // JavaScript (without the u flag) reads these as literals
      this.i++
      return lit(c.charCodeAt(0))
    }
    if (c === '{') {
      if (this.braceQuantifierAhead()) this.fail('nothing-to-repeat')
      this.i++
      return lit(123)
    }
    this.i++
    return lit(c.charCodeAt(0))
  }

  group() {
    this.i++ // (
    if (this.peek() === '?') {
      if (this.s[this.i + 1] === ':') this.i += 2
      else this.fail('unsupported') // look-arounds, named groups, flags
    }
    const inner = this.alt()
    if (this.peek() !== ')') this.fail('unbalanced')
    this.i++
    return inner
  }

  // an escape outside or inside a class; returns a node, or (inClass) a set part
  escape(inClass) {
    this.i++ // backslash
    if (this.eof()) this.fail('syntax')
    const c = this.s[this.i++]
    if ('dwsDWS'.includes(c)) return inClass ? { cls: c } : { t: 'char', set: { neg: false, ranges: [], classes: [c] } }
    if (c === 'b' || c === 'B') {
      if (inClass) {
        if (c === 'b') return { code: 8 } // [\b] is a backspace
        this.fail('unsupported')
      }
      return { t: 'assert', kind: c }
    }
    if (Object.hasOwn(SIMPLE_ESC, c)) {
      if (c === '0' && isDigit((this.peek() || '').charCodeAt(0))) this.fail('unsupported') // an octal escape
      return inClass ? { code: SIMPLE_ESC[c] } : lit(SIMPLE_ESC[c])
    }
    if (c === 'x' || c === 'u') {
      const n = c === 'x' ? 2 : 4
      const hex = this.s.slice(this.i, this.i + n)
      if (hex.length !== n || !HEX.test(hex)) this.fail('syntax')
      this.i += n
      const code = parseInt(hex, 16)
      return inClass ? { code } : lit(code)
    }
    // back-references (\1), \k<name>, \p{...}, \c and other letters: refused
    if (/[0-9A-Za-z]/.test(c)) this.fail('unsupported')
    // an escaped symbol is that symbol
    const code = c.charCodeAt(0)
    return inClass ? { code } : lit(code)
  }

  klass() {
    this.i++ // [
    const set = { neg: false, ranges: [], classes: [] }
    if (this.peek() === '^') {
      set.neg = true
      this.i++
    }
    // [] matches nothing and [^] anything, as in JavaScript
    while (!this.eof() && this.peek() !== ']') {
      const a = this.classAtom()
      if (this.peek() === '-' && this.i + 1 < this.s.length && this.s[this.i + 1] !== ']') {
        this.i++ // -
        const b = this.classAtom()
        if (a.cls || b.cls) {
          // [\w-.]: JavaScript reads the dash as itself
          for (const x of [a, { code: 45 }, b]) {
            if (x.cls) set.classes.push(x.cls)
            else set.ranges.push([x.code, x.code])
          }
          continue
        }
        if (b.code < a.code) this.fail('syntax')
        set.ranges.push([a.code, b.code])
        continue
      }
      if (a.cls) set.classes.push(a.cls)
      else set.ranges.push([a.code, a.code])
    }
    if (this.peek() !== ']') this.fail('unbalanced')
    this.i++
    return set
  }

  classAtom() {
    if (this.peek() === '\\') return this.escape(true)
    const code = this.s.charCodeAt(this.i)
    this.i++
    return { code }
  }
}

const lit = (code) => ({ t: 'char', set: { neg: false, ranges: [[code, code]], classes: [] } })

function hasQuantifier(node) {
  if (node.t === 'rep') return true
  if (node.t === 'seq' || node.t === 'alt') return node.items.some(hasQuantifier)
  return false
}

// ---------------------------------------------------------------- compiling
//
// States: { op: 'char', set, next } | { op: 'split', a, b } |
//         { op: 'assert', kind, next } | { op: 'match' }

function compile(ast) {
  const states = []
  const add = (s) => {
    states.push(s)
    if (states.length > LIMITS.states) throw new PatternError('too-big')
    return states.length - 1
  }
  // returns the start state of `node`, which continues at `next`
  const build = (node, next) => {
    switch (node.t) {
      case 'empty':
        return next
      case 'char':
        return add({ op: 'char', set: node.set, next })
      case 'assert':
        return add({ op: 'assert', kind: node.kind, next })
      case 'seq': {
        let at = next
        for (let k = node.items.length - 1; k >= 0; k--) at = build(node.items[k], at)
        return at
      }
      case 'alt': {
        let at = build(node.items[node.items.length - 1], next)
        for (let k = node.items.length - 2; k >= 0; k--) at = add({ op: 'split', a: build(node.items[k], next), b: at })
        return at
      }
      case 'rep': {
        const { min, max, item } = node
        let at = next
        if (max === Infinity) {
          // x*: a loop in front of next
          const loop = add({ op: 'split', a: -1, b: next })
          states[loop].a = build(item, loop)
          at = loop
        } else {
          // x{0,k}: k optional copies, each of which may stop at next
          for (let k = 0; k < max - min; k++) {
            const body = build(item, at)
            at = add({ op: 'split', a: body, b: next })
          }
        }
        for (let k = 0; k < min; k++) at = build(item, at)
        return at
      }
      default:
        throw new PatternError('syntax')
    }
  }
  const match = add({ op: 'match' })
  const start = build(ast, match)
  return { states, start }
}

// ---------------------------------------------------------------- running

function assertOk(kind, prev, cur) {
  if (kind === '^') return prev === -1
  if (kind === '$') return cur === -1
  const a = prev !== -1 && isWord(prev)
  const b = cur !== -1 && isWord(cur)
  return kind === 'b' ? a !== b : a === b
}

/**
 * Compile a pattern. Returns { ok: true, test(text) } or { ok: false, error },
 * with error one of: empty, too-long, syntax, unbalanced, nothing-to-repeat,
 * nested, quantified-assertion, unsupported, too-big. Never throws.
 */
export function compilePattern(source) {
  const src = typeof source === 'string' ? source : ''
  if (!src.trim()) return { ok: false, error: 'empty' }
  if (src.length > LIMITS.length) return { ok: false, error: 'too-long' }
  let prog
  try {
    prog = compile(new Parser(src).parse())
  } catch (e) {
    return { ok: false, error: e instanceof PatternError ? e.code : 'syntax' }
  }
  const { states, start } = prog
  const n = states.length
  // each character state gets a lookup table for ASCII, built once
  for (const st of states) {
    if (st.op !== 'char') continue
    st.ascii = new Uint8Array(128)
    for (let c = 0; c < 128; c++) st.ascii[c] = inSet(st.set, c) ? 1 : 0
  }
  const accepts = (st, c) => (c < 128 ? st.ascii[c] === 1 : inSet(st.set, c))
  // A Pike VM: the set of states the match can be in, one step per
  // character. `mark` stamps a state once per step, so each state is added
  // at most once per character: time is input length times states.
  const mark = new Int32Array(n)
  const stack = new Int32Array(n + 1)
  let cur = new Int32Array(n)
  let nxt = new Int32Array(n)
  const test = (text) => {
    const s = typeof text === 'string' ? text : ''
    let stamp = 1
    let curLen = 0
    let nxtLen = 0
    mark.fill(0)
    // add state i, and every state it reaches without a character, to a list;
    // true when the match state is reached
    const addState = (list, len, i, prev, c, out) => {
      let sp = 0
      stack[sp++] = i
      while (sp) {
        const k = stack[--sp]
        if (mark[k] === stamp) continue
        mark[k] = stamp
        const st = states[k]
        if (st.op === 'split') {
          stack[sp++] = st.b
          stack[sp++] = st.a
        } else if (st.op === 'assert') {
          if (assertOk(st.kind, prev, c)) stack[sp++] = st.next
        } else if (st.op === 'match') {
          return -1
        } else {
          list[len++] = k
        }
      }
      out.len = len
      return len
    }
    const box = { len: 0 }
    for (let pos = 0; pos <= s.length; pos++) {
      const prev = pos > 0 ? s.charCodeAt(pos - 1) : -1
      const c = pos < s.length ? s.charCodeAt(pos) : -1
      // a new attempt starts at every position (the search is unanchored)
      if (addState(cur, curLen, start, prev, c, box) === -1) return true
      curLen = box.len
      if (pos === s.length) break
      stamp++
      nxtLen = 0
      const after = pos + 1 < s.length ? s.charCodeAt(pos + 1) : -1
      for (let j = 0; j < curLen; j++) {
        const st = states[cur[j]]
        if (!accepts(st, c)) continue
        if (addState(nxt, nxtLen, st.next, c, after, box) === -1) return true
        nxtLen = box.len
      }
      const t = cur
      cur = nxt
      nxt = t
      curLen = nxtLen
    }
    return false
  }
  return { ok: true, test, states: n }
}

/** Whether any of the commands matches the pattern. False for a pattern that does not compile. */
export function anyCommandMatches(source, commands) {
  const p = compilePattern(source)
  if (!p.ok || !Array.isArray(commands)) return false
  return commands.some((c) => typeof c === 'string' && p.test(c))
}
