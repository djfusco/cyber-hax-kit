// The Kit's rules: which questions the wizard asks, which labs a setup can run,
// and the presets. Pure functions only (no DOM, no network), so the wizard and
// the Node tests share them.

import { AI, LAB } from './data/facts.js'

export const GOALS = [
  { id: 'linux', label: 'Linux', hint: 'Find your way around files and commands.' },
  { id: 'soc', label: 'SOC analysis', hint: 'Read logs, investigate an incident, work with an AI analyst.' },
  { id: 'crypto', label: 'Crypto basics', hint: 'Encoding, hashing and simple ciphers.' },
  { id: 'everything', label: 'Everything', hint: 'All four labs.' },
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

// Parts of the Kit that use AI, each of which can have its own provider.
export const AI_PARTS = [
  { id: 'terminal', lab: 'linux-files', label: 'Lab 1: the terminal\'s AI hints', allowNone: true },
  { id: 'soc', lab: 'soc-ai', label: 'Lab 4: the SOC analyst', allowNone: true },
  { id: 'docker', lab: 'soc-ai', label: 'The real Splunk lab (Open WebUI)', allowNone: false },
]

export const MEMORY_OPTIONS = [8, 16, 18, 24, 32, 36, 48, 64, 96, 128, 192]

// Lab order is the order they appear in a Workbench.
export const LAB_IDS = ['linux-files', 'log-reading', 'crypto-basics', 'soc-ai']

export const LAB_INFO = {
  'linux-files': { number: 1, title: 'Linux file investigation', runs: 'In your browser (a Linux terminal on a web page)', goals: ['linux'] },
  'log-reading': { number: 2, title: 'Reading logs by eye', runs: 'In your Workbench', goals: ['soc'] },
  'crypto-basics': { number: 3, title: 'Encoding, hashing and crypto basics', runs: 'In your Workbench, with CyberChef in another tab', goals: ['crypto'] },
  'soc-ai': { number: 4, title: 'SOC investigation with an AI analyst', runs: 'In your Workbench (a SOC console in the page)', goals: ['soc'] },
}

// Optional with lab 4: the real Splunk, MCP server and Open WebUI in Docker.
export const DOCKER_LAB = { id: 'soc-docker', number: '4+', title: 'The real Splunk lab on your laptop (advanced)', runs: 'On your laptop, in Docker' }

export const PRESETS = [
  { id: 'linux-beginner', label: 'Linux beginner', labs: ['linux-files', 'crypto-basics'], goal: 'linux' },
  { id: 'soc-starter', label: 'SOC analyst starter', labs: ['linux-files', 'log-reading', 'soc-ai'], goal: 'soc' },
  { id: 'everything', label: 'Everything', labs: [...LAB_IDS], goal: 'everything' },
]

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
}

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback)

/** Turn whatever the form (or a test) gives us into a complete, valid answer set. */
export function normalizeAnswers(input = {}) {
  const a = input && typeof input === 'object' ? input : {}
  const os = pick(a.os, OSES.map((o) => o.id), DEFAULT_ANSWERS.os)
  let memoryGb = Number.parseInt(a.memoryGb, 10)
  if (!Number.isFinite(memoryGb) || memoryGb < 1) memoryGb = DEFAULT_ANSWERS.memoryGb
  memoryGb = Math.min(memoryGb, 4096)
  const labs = Array.isArray(a.labs) ? LAB_IDS.filter((id) => a.labs.includes(id)) : []
  const title = typeof a.title === 'string' ? a.title.replace(/\s+/g, ' ').trim().slice(0, 80) : ''
  return {
    goal: pick(a.goal, GOALS.map((g) => g.id), DEFAULT_ANSWERS.goal),
    os,
    memoryGb,
    appleSilicon: os === 'macos' ? a.appleSilicon !== false : false,
    ai: pick(a.ai, AI_CHOICES.map((c) => c.id), DEFAULT_ANSWERS.ai),
    labs,
    docker: a.docker === true,
    aiParts: Object.fromEntries(AI_PARTS.map((part) => [part.id, pick(a.aiParts && a.aiParts[part.id], ['same', ...AI_CHOICES.map((c) => c.id)], 'same')])),
    title,
  }
}

/** Labs that fit a goal, used to pre-tick step 3. */
export function labsForGoal(goal) {
  if (goal === 'everything') return [...LAB_IDS]
  return LAB_IDS.filter((id) => LAB_INFO[id].goals.includes(goal))
}

/** The AI each part will use: its own choice, or the Workbench's default. */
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

/** Can this setup run a lab? Every lab now runs in the browser. Returns { ok, reason }. */
export function labAvailability(labId, answers) {
  normalizeAnswers(answers)
  return { ok: true, reason: '' }
}

/** Can this machine run the optional Docker lab (real Splunk)? Returns { ok, reason }. */
export function dockerAvailability(answers) {
  const a = normalizeAnswers(answers)
  if (a.os !== 'macos') {
    return { ok: false, reason: `The real Splunk lab runs Splunk, the MCP server and Open WebUI in Docker, and has only been tested on macOS so far. It is not offered for ${OSES.find((o) => o.id === a.os).label} yet. The SOC console in your Workbench works on any computer.` }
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
  let docker = false
  if (a.docker && labs.includes('soc-ai')) {
    const av = dockerAvailability(a)
    if (av.ok) docker = true
    else skipped.push({ id: DOCKER_LAB.id, reason: av.reason })
  }
  return {
    answers: a,
    labs,
    skipped,
    docker,
    ai: a.ai,
    aiFor: aiFor(a),
    // which providers this Workbench uses anywhere (for the pages about the whole Workbench)
    uses: (() => {
      const ai = aiFor(a)
      const present = AI_PARTS.filter((part) => labs.includes(part.lab) && (part.id !== 'docker' || docker))
      return { ollama: present.some((p) => ai[p.id] === 'ollama'), openrouter: present.some((p) => ai[p.id] === 'openrouter') }
    })(),
    title: a.title || 'My Cyber Workbench',
    lab: LAB,
  }
}
