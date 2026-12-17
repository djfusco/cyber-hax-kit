// npm run new:lab: start a library lab from a template (docs/add-your-lab.md).
// Writes catalog/<skills|missions>/<id>/ with lab.yaml (every required
// field), page.html (the shared lab layout, to write in HAX), exercise.html
// (made from lab.yaml, as convert-catalog does) and lineage.json. Refuses an id that exists or breaks the id rule, and never
// overwrites a file. The parsing and the files are pure; createLab writes.

import fs from 'node:fs'
import path from 'node:path'
import { CONNECTIONS, LAB_LICENSES, labIdProblem, plainTextProblem, toolUrlProblem, STARTER_MARK } from '../../labs/shared/catalog-validate.js'
import { answerHash } from '../../labs/shared/hash.js'
import { labToExercise } from '../../src/convert-lab.js'
import { CONNECTIONS as CONNECTION_TEXT } from '../../src/kit.js'
import { reflection } from '../../src/content/catalog-pages.js'
import { collapse, h, h2, h3, ol, p, raw, ul } from '../../src/html.js'

export const KINDS = ['skill', 'mission']
export const TITLE_MAX = 120
export const AUTHOR_MAX = 200
/** The flags new:lab takes. Booleans take no value. */
export const FLAGS = Object.freeze({
  id: 'value', title: 'value', connection: 'value', kind: 'value', author: 'value', license: 'value', 'tool-url': 'value', root: 'value',
  'license-apache': 'boolean', help: 'boolean',
})
/** The answer the starter goal's hash is made from. The author replaces it. */
export const STARTER_ANSWER = 'starter'
const GROUP = { skill: 'skills', mission: 'missions' }

/**
 * Read new:lab's flags: --name value or --name=value. Unknown, repeated or
 * empty flags are problems, never guesses.
 * @param {string[]} argv process.argv.slice(2)
 * @returns {{ values: Record<string, string|boolean>, problems: string[] }}
 */
export function parseNewLabArgs(argv) {
  const values = {}
  const problems = []
  const args = Array.isArray(argv) ? argv : []
  for (let i = 0; i < args.length; i++) {
    const arg = String(args[i])
    const m = /^--([a-z][a-z-]*)(?:=([\s\S]*))?$/.exec(arg)
    if (!m) {
      problems.push(`${JSON.stringify(arg.slice(0, 60))} is not a flag. Flags look like --id my-lab (npm run new:lab -- --help lists them).`)
      continue
    }
    const [, name, inline] = m
    if (!Object.hasOwn(FLAGS, name)) {
      problems.push(`--${name} is not a flag new:lab knows. It takes ${Object.keys(FLAGS).map((f) => `--${f}`).join(', ')}.`)
      if (inline === undefined && args[i + 1] !== undefined && !String(args[i + 1]).startsWith('--')) i++ // its value, if any
      continue
    }
    if (Object.hasOwn(values, name)) {
      problems.push(`--${name} is given twice. Give it once.`)
      if (FLAGS[name] === 'value' && inline === undefined && args[i + 1] !== undefined && !String(args[i + 1]).startsWith('--')) i++
      continue
    }
    if (FLAGS[name] === 'boolean') {
      if (inline !== undefined) problems.push(`--${name} takes no value.`)
      else values[name] = true
      continue
    }
    let v = inline
    if (v === undefined) {
      const next = args[i + 1]
      if (next === undefined || String(next).startsWith('--')) {
        problems.push(`--${name} needs a value, such as --${name} ${name === 'id' ? 'my-lab' : '...'}.`)
        continue
      }
      v = String(next)
      i++
    }
    if (!v.trim()) problems.push(`--${name} is empty.`)
    else values[name] = v
  }
  return { values, problems }
}

/** What new:lab asks for in a terminal, in order, when no flag gave it. */
export const QUESTIONS = Object.freeze([
  ['id', 'Lab id (lower case letters, digits and dashes, such as count-failed-sign-ins)'],
  ['title', 'Title'],
  ['connection', 'Connection: page (no tool), window (a web tool in the page) or program (on the student\'s computer)'],
  ['tool-url', 'The web tool\'s https address', (v) => v.connection === 'window'],
  ['author', 'Author, as you want to be credited'],
  ['license', 'Licence, an SPDX id (such as Apache-2.0 or CC-BY-4.0)', (v) => !v['license-apache']],
])

/**
 * Ask for each missing value until it is given. There is no default licence:
 * an empty answer asks again.
 * @param {Record<string, string|boolean>} values changed in place
 * @param {(question: string) => Promise<string>} ask
 */
export async function askMissing(values, ask) {
  for (const [name, question, when] of QUESTIONS) {
    if (when && !when(values)) continue
    while (!values[name]) {
      const a = String(await ask(question)).trim()
      if (a) values[name] = a
    }
  }
  return values
}

/** The license the author chose: --license, or Apache-2.0 only when they confirmed it with --license-apache. */
export const chosenLicense = (values) => (values.license ? values.license : values['license-apache'] ? 'Apache-2.0' : '')

/**
 * What is missing or wrong in a full set of answers, as plain-language problems.
 * @param {Record<string, string|boolean>} values
 * @returns {string[]}
 */
export function newLabProblems(values) {
  const out = []
  const v = values || {}
  if (!v.id) out.push('--id is missing: the lab\'s id, such as --id count-failed-sign-ins. It is also its folder name.')
  else {
    const why = labIdProblem(v.id)
    if (why) out.push(`--id ${why}`)
  }
  if (!v.title) out.push('--title is missing: the lab\'s name, such as --title "Count the failed sign-ins".')
  else {
    const why = plainTextProblem(v.title, TITLE_MAX)
    if (why) out.push(`--title ${why}.`)
  }
  if (!v.connection) out.push('--connection is missing: page (no tool), window (a web tool in the page) or program (something on the student\'s computer).')
  else if (!CONNECTIONS.includes(v.connection)) out.push(`--connection must be page, window or program, not ${JSON.stringify(v.connection)}.`)
  if (v.kind !== undefined && !KINDS.includes(v.kind)) out.push(`--kind must be skill or mission, not ${JSON.stringify(v.kind)}.`)
  if (!v.author) out.push('--author is missing: who wrote the lab, as you want to be credited, such as --author "Ada Lovelace".')
  else {
    const why = plainTextProblem(v.author, AUTHOR_MAX)
    if (why) out.push(`--author ${why}.`)
  }
  if (v.license && v['license-apache']) out.push('Give --license or --license-apache, not both.')
  const lic = chosenLicense(v)
  if (!lic) out.push(`Say the lab's licence: --license <SPDX id> (one of ${Object.keys(LAB_LICENSES).join(', ')}), or --license-apache to confirm Apache-2.0, the kit's own.`)
  else if (!Object.hasOwn(LAB_LICENSES, lic)) out.push(`--license ${JSON.stringify(lic)} is not one the library takes. Use one of ${Object.keys(LAB_LICENSES).join(', ')}.`)
  if (v.connection === 'window') {
    if (!v['tool-url']) out.push('--tool-url is missing: a window lab shows a web tool, so give its https address, such as --tool-url https://gchq.github.io/CyberChef/.')
    else {
      const why = toolUrlProblem(v['tool-url'])
      if (why) out.push(`--tool-url ${why}.`)
    }
  } else if (v['tool-url']) out.push('--tool-url is only for a window lab (--connection window).')
  return out
}

const q = (s) => JSON.stringify(String(s)) // a JSON string is a YAML double-quoted string

/**
 * The starter lab.yaml, as text with comments for the author.
 * @param {{ id: string, title: string, connection: string, kind?: string, author: string, license: string, toolUrl?: string }} o
 * @param {string} hash sha256 of the starter answer, made with the lab id
 */
export function starterLabYaml(o, hash) {
  const kind = o.kind || 'skill'
  const R = STARTER_MARK
  const tool = o.connection === 'window' ? 'web' : 'none'
  const goalKey = kind === 'mission' ? 'milestones' : 'goals'
  const lines = [
    `# ${o.title}: a library lab. How to fill it in: docs/add-your-lab.md`,
    '# Every line that says "Replace with" is yours to write. npm run check:lab',
    `# ${o.id} says what is still missing.`,
    `id: ${o.id}`,
    `kind: ${kind}`,
    'order: 900',
    `title: ${q(o.title)}`,
    `summary: "${R} one sentence: what the student does and what they learn."`,
    'level: beginner          # beginner, intermediate or advanced',
    'minutes: 20',
    `tool: ${tool}${tool === 'web' ? '                # a web tool on its own site, at tool_url' : '               # none: no tool in the page'}`,
    ...(tool === 'web' ? [`tool_url: ${q(o.toolUrl)}`] : []),
    '# the library entry',
    `connection: ${o.connection}     # page, window or program`,
    ...(o.connection === 'program'
      ? ['needs:                   # what the student needs, one short line each; page.html lists the same', `  - "${PROGRAM_NEED}"`]
      : ['needs: []                # what the student needs, one short line each; [] when a browser is enough']),
    'version: 1',
    `author: ${q(o.author)}`,
    `license: ${o.license}`,
    ...(kind === 'skill' ? ['pass_score: 100'] : []),
    'builds_on: []',
    'pages: html              # the page is page.html, beside this file: write it in HAX',
    'topics: []',
    '',
  ]
  if (kind === 'mission') {
    lines.push('briefing: |', `  ${R} the situation: what happened, and what the student must find out.`, '')
  }
  lines.push(
    '# one line for the lab runner; the page itself is page.html',
    'instructions: |',
    `  ${R} one line: what the student does in the lab.`,
    '',
    `${goalKey}:`,
    '  - id: first-goal',
    `    title: "${R} what the student finds"`,
    '    demonstration: The learner typed the answer.',
    ...(kind === 'skill' ? ['    weight: 100'] : []),
    '    evidence: answer',
    `    prompt: "${R} the question the student answers"`,
    `    # one hash per accepted answer: node scripts/hash-answer.mjs ${o.id} "<answer>"`,
    '    # (this one is the starter\'s, so replace it). Never write the answer itself here.',
    `    answer_sha256: ['${hash}']`,
    '',
  )
  if (kind === 'mission') {
    lines.push('final_questions:', '  - id: first-goal', `    prompt: "${R} the question the student answers"`, '')
  }
  return `${lines.join('\n')}`
}

const PROGRAM_NEED = `${STARTER_MARK} the program, and where it comes from`

/**
 * The starter page.html: the shared lab layout (catalog/templates/cyber-lab-page.html)
 * cut to this lab's connection, with "Replace with" where the author writes.
 * The kit puts the lab itself in it, before Briefing and steps.
 */
export function starterPageHtml(o) {
  const R = STARTER_MARK
  const c = CONNECTION_TEXT[o.connection]
  const html = h(
    p(`${R} one line: what the student will do, the level, about how long it takes, and which lab to do first.`),
    h2('What you need'),
    p(`**${c.label}.** ${c.hint}`),
    o.connection === 'program' ? ul([PROGRAM_NEED]) : p('A web browser. Nothing else.'),
    h2('The lab'),
    o.connection === 'program' ? h(
      p('This lab runs on your own computer. This page links to the program and never opens it for you.'),
      h3('Set it up'),
      ol([`${R} how to install the program, and link to where it comes from.`]),
      h3('Open the lab'),
      ol([`${R} how to open the lab in the program.`, 'Come back to this page and type your answers in the lab below.']),
    ) : null,
    o.connection === 'window' ? p(`${R} one line: what to do in the tool, then answer in the lab below it.`) : null,
    p(`${R} one line: what to do in the lab below, then press **Check my progress**.`),
    h2('Briefing and steps'),
    collapse('About this lab', h(p(`${R} the scene: what happened, and why it matters.`), h3('What you will practise'), ul([`${R} a skill.`]))),
    collapse('Step by step', ol([`${R} the first step.`, 'Type each answer in the lab, then press **Check my progress**.'])),
    h2('Hints'),
    p('Open one only when you are stuck. Each gives away a little more.'),
    collapse('Hint: a nudge', p(`${R} where to look, without the answer.`)),
    reflection([]),
    raw('<p>Your results are in <a href="my-progress">My progress</a>.</p>'),
  )
  return `${html}\n`
}

/** The starter lineage.json: this lab is the first and only entry (kit-schema lineage). */
export function starterLineage(o, today) {
  const group = GROUP[o.kind || 'skill']
  return [{
    title: o.title,
    source: `https://github.com/djfusco/cyber-hax-kit/tree/main/catalog/${group}/${o.id}/exercise.html`,
    author: { name: o.author },
    license: { id: o.license, url: LAB_LICENSES[o.license] },
    date: today,
    modified: false,
  }]
}

/** Normalize parsed flags into the starter's options. */
export function starterOptions(values) {
  return { id: values.id, title: values.title, connection: values.connection, kind: values.kind || 'skill', author: values.author, license: chosenLicense(values), toolUrl: values['tool-url'] || '' }
}

/**
 * Every file of the starter lab, by path relative to the repository root.
 * @returns {Promise<Record<string, string>>}
 */
export async function starterFiles(values, { today = new Date().toISOString().slice(0, 10), yaml } = {}) {
  const o = starterOptions(values)
  const dir = `catalog/${GROUP[o.kind]}/${o.id}`
  const text = starterLabYaml(o, await answerHash(o.id, STARTER_ANSWER))
  const lab = yaml.load(text, { schema: yaml.JSON_SCHEMA })
  return {
    [`${dir}/lab.yaml`]: text,
    [`${dir}/page.html`]: starterPageHtml(o),
    [`${dir}/exercise.html`]: labToExercise(lab),
    [`${dir}/lineage.json`]: `${JSON.stringify(starterLineage(o, today), null, 2)}\n`,
  }
}

/** Ids already in the catalog under root, from skills and missions alike. */
export function existingIds(root) {
  const out = new Set()
  for (const group of Object.values(GROUP)) {
    const dir = path.join(root, 'catalog', group)
    if (fs.existsSync(dir)) for (const name of fs.readdirSync(dir)) out.add(name)
  }
  return out
}

/**
 * Make the starter lab under root. Refuses an existing id (as a skill or a
 * mission) and never overwrites: the folder is made new, and every file is
 * opened with 'wx'.
 * @returns {Promise<{ problems: string[], written: string[] }>}
 */
export async function createLab(root, values, opts) {
  const problems = newLabProblems(values)
  if (problems.length) return { problems, written: [] }
  const o = starterOptions(values)
  if (existingIds(root).has(o.id)) return { problems: [`A lab with the id ${o.id} already exists in catalog/. Pick another id; new:lab never changes an existing lab.`], written: [] }
  const files = await starterFiles(values, opts)
  const dir = path.join(root, 'catalog', GROUP[o.kind], o.id)
  fs.mkdirSync(path.dirname(dir), { recursive: true })
  try {
    fs.mkdirSync(dir) // not recursive: fails if the folder appeared meanwhile
  } catch (e) {
    return { problems: [`catalog/${GROUP[o.kind]}/${o.id} could not be made (${e.code || e.message}). new:lab never writes into an existing folder.`], written: [] }
  }
  const written = []
  for (const [rel, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(root, rel), body, { flag: 'wx' })
    written.push(rel)
  }
  return { problems: [], written }
}
