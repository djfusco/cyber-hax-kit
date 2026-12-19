// The Kit's rules: which questions the wizard asks, which labs a setup can run,
// and the presets. Pure functions only (no DOM, no network), so the wizard and
// the Node tests share them.

import { AI, LAB } from './data/facts.js'
import { CATALOG } from './data/catalog.js'
import { EXERCISES } from './data/exercises.js'
import { TOOL_SENDS_EVIDENCE } from './convert-lab.js'

// What a person can work on: every skill and mission in the catalog
// (catalog/**/lab.yaml, compiled to src/data/catalog.js by npm run build:catalog).
const TOPIC_GOALS = { linux: 'linux', permissions: 'linux', files: 'linux', compression: 'linux', logs: 'soc', soc: 'soc', splunk: 'soc', 'incident-response': 'soc', crypto: 'crypto', encoding: 'crypto', hashing: 'crypto' }

export const GOALS = [
  { id: 'linux', label: 'Linux', hint: 'Find your way around files and commands.' },
  { id: 'soc', label: 'SOC analysis', hint: 'Read logs, investigate an incident, work with an AI analyst.' },
  { id: 'crypto', label: 'Crypto basics', hint: 'Encoding, hashing and simple ciphers.' },
  { id: 'everything', label: 'Everything', hint: 'Every skill and mission in this Kit that needs nothing installed.' },
]

export const OSES = [
  { id: 'macos', label: 'macOS' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' },
  { id: 'chromeos', label: 'ChromeOS' },
]

export const AI_CHOICES = [
  { id: 'ollama', label: AI.ollama.label },
  { id: 'openrouter', label: AI.openrouter.label },
  { id: 'none', label: 'No AI for now' },
]

const RUNS = { terminal: 'In your site: a Linux terminal in the page', soc: 'In your site: a SOC console in the page', cyberchef: 'In your site, with CyberChef in the page', web: 'In your site: a web tool from its own site, in the page', none: 'In your site' }
const runsFor = (l) => (l.connection === 'program' ? 'On your computer: the page links to a program you install, and checks your typed answers' : RUNS[l.tool])

/**
 * How a lab connects (lab.yaml connection), in a learner's words. A page or
 * window lab needs nothing installed; a program lab does.
 */
export const CONNECTIONS = Object.freeze({
  page: { label: 'In the page', hint: 'Everything is on the page. Nothing to install.' },
  window: { label: 'A web tool in the page', hint: 'The tool opens inside the page. Nothing to install.' },
  program: { label: 'A program on your computer', hint: 'You install a program, and the page links to it.' },
})
/** Nothing to install: the lab runs in the browser (page or window). */
export const nothingToInstall = (id) => LAB_INFO[id] && LAB_INFO[id].connection !== 'program'
/** "Needs: ..." in one line, for a picker. */
export function needsText(id) {
  const info = LAB_INFO[id]
  if (!info) return ''
  return `Needs: ${info.needs.length ? info.needs.join('; ') : 'a web browser, nothing to install'}.`
}
const sorted = [...CATALOG].sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'skill' ? -1 : 1) || (a.order || 999) - (b.order || 999) || a.title.localeCompare(b.title))

// Which Kits a lab is in: lab.yaml `kits:` lists them; a lab without it is
// in both. The Cyber Kit Generator (this file's wizard) offers LAB_IDS; the
// Cybersecurity Lab Kit (src/lab-kit) offers ALL_LAB_IDS.
export const CATALOG_KITS = Object.freeze({ generator: 'cyber-kit-generator', labKit: 'cybersecurity-lab-kit' })
const inKit = (lab, kit) => !Array.isArray(lab.kits) || lab.kits.includes(kit)

// Lab order is the order they appear in a site: skills, then missions.
export const ALL_LAB_IDS = sorted.map((l) => l.id)
export const LAB_IDS = sorted.filter((l) => inKit(l, CATALOG_KITS.generator)).map((l) => l.id)
export const LAB_KIT_LAB_IDS = sorted.filter((l) => inKit(l, CATALOG_KITS.labKit)).map((l) => l.id)

export const LAB_INFO = Object.fromEntries(sorted.map((l) => [l.id, {
  kind: l.kind,
  title: l.title,
  label: `${l.kind === 'mission' ? 'Mission' : 'Skill'}: ${l.title}`,
  summary: l.summary,
  level: l.level,
  minutes: l.minutes,
  tool: l.tool,
  aiPart: l.ai_part || null,
  buildsOn: l.builds_on || [],
  runs: runsFor(l),
  // the library entry (lab.yaml; validated by build-catalog)
  connection: l.connection,
  needs: [...(l.needs || [])],
  version: l.version,
  author: l.author,
  license: l.license,
  goals: [...new Set((l.topics || []).map((t) => TOPIC_GOALS[t]).filter(Boolean))],
}]))
export const labById = (id) => CATALOG.find((l) => l.id === id)
/** A lab's page slug in the site: skills/<id> or missions/<id>. */
export const labSlug = (id) => `${(labById(id) || {}).kind === 'mission' ? 'missions' : 'skills'}/${id}`

// Parts of the Kit that use AI, each of which can have its own provider. A part
// is in a site when any of its labs needs it.
export const AI_PARTS = [
  { id: 'terminal', label: 'The terminal\'s AI hints and checks (terminal skills)', allowNone: true, uses: (labs) => labs.some((id) => LAB_INFO[id] && LAB_INFO[id].tool === 'terminal') },
  { id: 'soc', label: 'The SOC analyst (missions)', allowNone: true, uses: (labs) => labs.some((id) => LAB_INFO[id] && LAB_INFO[id].tool === 'soc') },
  { id: 'docker', label: 'The real Splunk lab (Open WebUI)', allowNone: false, uses: (labs, docker) => docker },
]

export const MEMORY_OPTIONS = [8, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192]

// The real Splunk, MCP server and Open WebUI in Docker: a program lab in the
// library (catalog/skills/real-splunk-lab) since Phase 1. It was an add-on to
// the suspicious-account mission; an old answer set's `docker: true` still
// adds it. Choosing it adds the Real Splunk lab setup pages, at the same
// addresses as before.
export const DOCKER_MISSION = 'suspicious-account'
export const DOCKER_LAB_ID = 'real-splunk-lab'
export const DOCKER_LAB = { id: DOCKER_LAB_ID, title: 'The real Splunk lab on your laptop (advanced)', label: 'The real Splunk lab on your laptop (advanced)', runs: 'On your laptop, in Docker' }

const has = (id) => LAB_IDS.includes(id)
/**
 * The kit's own labs. Only these may be ticked for anyone: by a preset, a
 * goal or the Lab Kit's levels. A lab added to the library by pull request
 * (docs/add-your-lab.md) is offered in both pickers but starts unticked, so
 * a new lab never changes the sites people get by default. A maintainer adds
 * an id here to change that.
 */
export const KIT_OWN_LABS = Object.freeze(['crypto-basics', 'dispatch-bin', 'incident-response-tabletop', 'linux-file-permissions', 'log-reading', 'passwords-and-hashing', 'real-splunk-lab', 'spotting-phishing', 'suspicious-account', 'tcp-handshake-wireshark'])
/** May this lab be ticked for the learner, before they choose? Only the kit's own labs that need nothing installed. */
export const tickedByDefault = (id) => KIT_OWN_LABS.includes(id) && Boolean(LAB_INFO[id]) && LAB_INFO[id].connection !== 'program'
/** Labs that need something installed, or came from outside, are never ticked for the learner: they choose them. */
const browserOnly = (ids) => ids.filter(tickedByDefault)
export const PRESETS = [
  { id: 'linux-beginner', label: 'Linux beginner', labs: ['dispatch-bin', 'linux-file-permissions', 'crypto-basics'].filter(has), goal: 'linux' },
  { id: 'soc-starter', label: 'SOC analyst starter', labs: ['dispatch-bin', 'log-reading', 'suspicious-account'].filter(has), goal: 'soc' },
  { id: 'everything', label: 'Everything', labs: browserOnly(LAB_IDS), goal: 'everything' },
]

/**
 * The output a new site gets, by default. One setting, here only.
 * - 'embeds' (the default, Dave 2026-12-08): every lab is an embedded page
 *   from the Kit, and the site carries no code of its own.
 * - 'exercises': a lab whose goals the page can check is a <cyber-lab>
 *   exercise you can edit in HAX, and the site carries the Kit's elements.
 * The wizard's Advanced box "Labs as editable exercises" starts from this.
 */
export const DEFAULT_LAB_OUTPUT = 'embeds'

export const DEFAULT_ANSWERS = {
  goal: 'everything',
  os: 'macos',
  memoryGb: 16,
  appleSilicon: true,
  ai: 'openrouter',
  labs: [],
  docker: false,
  aiParts: {},
  title: '',
  // true: every lab page embeds the lab runner, and the site carries no code
  // of its own. From DEFAULT_LAB_OUTPUT; false gives the exercises.
  embedsOnly: DEFAULT_LAB_OUTPUT === 'embeds',
}

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback)

/** Turn whatever the form (or a test) gives us into a complete, valid answer set. */
export function normalizeAnswers(input = {}) {
  const a = input && typeof input === 'object' ? input : {}
  const os = pick(a.os, OSES.map((o) => o.id), DEFAULT_ANSWERS.os)
  let memoryGb = Number.parseInt(a.memoryGb, 10)
  if (!Number.isFinite(memoryGb) || memoryGb < 1) memoryGb = DEFAULT_ANSWERS.memoryGb
  memoryGb = Math.min(memoryGb, 4096)
  // `docker: true` (answer sets from before Phase 1) means the real Splunk lab
  const wanted = Array.isArray(a.labs) ? a.labs : []
  // library: 'all' (only from an instructor's Kit link, src/wizard-start.js)
  // lets the wizard build any lab in the catalog, the Lab Kit's too. Without
  // it the wizard offers LAB_IDS, as it always has.
  const all = a.library === 'all'
  const labs = (all ? ALL_LAB_IDS : LAB_IDS).filter((id) => wanted.includes(id) || (id === DOCKER_LAB_ID && a.docker === true))
  const title = typeof a.title === 'string' ? a.title.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  return {
    goal: pick(a.goal, GOALS.map((g) => g.id), DEFAULT_ANSWERS.goal),
    os,
    memoryGb,
    appleSilicon: os === 'macos' ? a.appleSilicon !== false : false,
    ai: pick(a.ai, AI_CHOICES.map((c) => c.id), DEFAULT_ANSWERS.ai),
    labs,
    docker: labs.includes(DOCKER_LAB_ID),
    aiParts: Object.fromEntries(AI_PARTS.map((part) => [part.id, pick(a.aiParts && a.aiParts[part.id], ['same', ...AI_CHOICES.map((c) => c.id)], 'same')])),
    title,
    embedsOnly: typeof a.embedsOnly === 'boolean' ? a.embedsOnly : DEFAULT_ANSWERS.embedsOnly,
    ...(all ? { library: 'all' } : {}),
  }
}

/**
 * Whether a lab's page can be its <cyber-lab> exercise (catalog/**\/exercise.html).
 * Yes when its tool sends evidence (the SOC console), or when no goal needs
 * evidence from the tool (answers, AI-judged goals). The terminal labs check
 * the commands run, and the terminal sends no evidence until phase 5, so they
 * keep the lab runner.
 */
export function exerciseUsable(id) {
  const x = EXERCISES[id]
  const lab = labById(id)
  if (!x || !lab) return false
  return TOOL_SENDS_EVIDENCE[lab.tool] === true || !/\skind="command"/.test(x.html)
}

/** The exercises on a site whose goals the learner's AI judges. */
export function judgedExercises(plan) {
  return (plan.exercises || []).filter((id) => /\skind="judgement"/.test(EXERCISES[id].html))
}

/** Labs that fit a goal, used to pre-tick step 3. */
export function labsForGoal(goal) {
  if (goal === 'everything') return browserOnly(LAB_IDS)
  return browserOnly(LAB_IDS.filter((id) => LAB_INFO[id].goals.includes(goal)))
}

/** The AI each part will use: its own choice, or the site's default. */
export function aiFor(answers) {
  const a = normalizeAnswers(answers)
  return Object.fromEntries(AI_PARTS.map((part) => [part.id, a.aiParts[part.id] === 'same' ? a.ai : a.aiParts[part.id]]))
}

/** Advice about the AI choice for this machine (step 2). */
export function aiAdvice(answers) {
  const a = normalizeAnswers(answers)
  const ai = aiFor(a)
  const notes = []
  const localParts = AI_PARTS.filter((part) => ai[part.id] === 'ollama')
  if (localParts.length && a.memoryGb < AI.ollama.minMemoryGb) {
    notes.push({
      level: 'steer',
      text: `The local model (${AI.ollama.model}) needs about ${AI.ollama.minMemoryGb} GB of memory and your machine has ${a.memoryGb} GB. For ${localParts.map((p) => p.label).join(' and ')}, choose cloud AI with OpenRouter instead, or "No AI for now" (or use a smaller Ollama model that supports tools).`,
    })
  }
  if (localParts.length && a.os !== 'macos') {
    notes.push({ level: 'info', text: 'Ollama runs on Windows and Linux too, but the real Splunk lab has only been tested on macOS.' })
  }
  return notes
}

/** Can this setup run a lab? Every lab but the real Splunk lab runs on any computer. Returns { ok, reason }. */
export function labAvailability(labId, answers) {
  if (labId === DOCKER_LAB_ID) return dockerAvailability(answers)
  normalizeAnswers(answers)
  return { ok: true, reason: '' }
}

/** Can this machine run the optional Docker lab (real Splunk)? Returns { ok, reason }. */
export function dockerAvailability(answers) {
  const a = normalizeAnswers(answers)
  if (a.os !== 'macos') {
    return { ok: false, reason: `The real Splunk lab runs Splunk, the MCP server and Open WebUI in Docker, and has only been tested on macOS so far. It is not offered for ${OSES.find((o) => o.id === a.os).label} yet. The SOC console in your site works on any computer.` }
  }
  const dockerAi = aiFor(a).docker
  if (dockerAi === 'none') {
    return { ok: false, reason: 'The real Splunk lab is built around an AI analyst, so it needs an AI choice. Pick local or cloud AI for it in step 2.' }
  }
  if (a.memoryGb < 16) {
    return { ok: false, reason: `The real Splunk lab needs at least 16 GB of memory: Splunk alone uses 4 GB inside Docker. Your machine has ${a.memoryGb} GB.` }
  }
  if (dockerAi === 'ollama' && a.memoryGb < AI.ollama.minMemoryGb) {
    return { ok: false, reason: `With local AI, the real Splunk lab needs about ${AI.ollama.minMemoryGb} GB of memory for the ${AI.ollama.modelSizeGb} GB model plus Docker. Your machine has ${a.memoryGb} GB, so choose cloud AI in step 2.` }
  }
  return { ok: true, reason: '' }
}

/** Everything the builder needs: answers plus the labs that will actually be built. */
export function plan(answers) {
  const a = normalizeAnswers(answers)
  const chosen = a.labs.length ? a.labs : labsForGoal(a.goal)
  const labs = []
  const skipped = []
  for (const id of chosen) {
    const av = labAvailability(id, a)
    if (av.ok) labs.push(id)
    else skipped.push({ id, reason: av.reason })
  }
  // the real Splunk lab is a lab like any other; labAvailability skipped it above when this computer can't run it
  const docker = labs.includes(DOCKER_LAB_ID)
  return {
    answers: a,
    labs,
    skipped,
    docker,
    // which AI parts this site has
    parts: Object.fromEntries(AI_PARTS.map((part) => [part.id, part.uses(labs, docker)])),
    ai: a.ai,
    aiFor: aiFor(a),
    // which providers this site uses anywhere (for the pages about the whole site)
    uses: (() => {
      const ai = aiFor(a)
      const present = AI_PARTS.filter((part) => part.uses(labs, docker))
      return { ollama: present.some((p) => ai[p.id] === 'ollama'), openrouter: present.some((p) => ai[p.id] === 'openrouter') }
    })(),
    // labs whose page is the <cyber-lab> exercise; the rest embed the runner
    exercises: a.embedsOnly ? [] : labs.filter(exerciseUsable),
    title: a.title || 'My Cyber Lab Site',
    lab: LAB,
  }
}
