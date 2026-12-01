// Notebook and portfolio pages the student writes in. Reflection prompts are
// matched to novices (summarise, give an example), per hax-reflection-prompts.

import { LAB, TERMINAL } from '../data/facts.js'
import { LAB_INFO } from '../kit.js'
import { esc, ext, h, h2, note, p, raw, table, ul } from '../html.js'

const write = (prompt) => h(h2(prompt), p('Write here.'))

export function notebookIndex(plan) {
  return h(
    p('These pages are yours. Click **Edit** in HAX and write over the "Write here." lines. Keep one page per lab, then pull your best work into your portfolio.'),
    note('warning', 'No secrets in your notebook', 'Never paste a password, an API key or your .env file into these pages. Copy commands and findings, not credentials.'),
    ul(['One notebook page for each lab you chose.', '**My portfolio**: a short summary of what you can do now, with evidence.']),
  )
}

export function labNotebook(labId) {
  const shared = [
    write('What I was asked to do'),
    write('What I did (the commands or steps, in order)'),
    write('What I found'),
    write('The evidence for each finding'),
  ]
  const extra = {
    'linux-files': [write('Which command told me the file type, and how I knew'), write('One thing I would check next')],
    'log-reading': [write('My timeline (time, host, account, what happened)'), write('Lines that looked suspicious but were normal, and why')],
    'crypto-basics': [write('Encoding, hashing and encryption in my own words'), write('One place I have seen each of them')],
    'soc-ai': [
      write('The AI analyst\'s findings'),
      raw('<h2>My findings compared with the AI\'s</h2>'),
      table(['Finding', 'I found it (lab 2)', 'The AI found it', 'I checked the evidence'], [['', '', '', ''], ['', '', '', ''], ['', '', '', '']], 'Comparison'),
      write('Where the AI was wrong, missed something, or was tricked'),
    ],
  }
  return h(p(`Notes for lab ${LAB_INFO[labId].number}: ${LAB_INFO[labId].title}.`), shared, extra[labId] || [], write('One thing I am still unsure about'))
}

export function portfolioPage(plan) {
  return h(
    p('A short page you could show someone: what you can do now, and the proof. Fill it in when you finish your labs.'),
    write('What I can do now'),
    p('For each skill, link to the notebook page that shows it.'),
    table(['Skill', 'Evidence (notebook page)'], plan.labs.map((id) => [LAB_INFO[id].title, '']), 'Skills and evidence'),
    write('The finding I am proudest of, and how I verified it'),
    write('What I would learn next'),
  )
}

export function licensesPage(plan) {
  const rows = [
    ['This Workbench', 'Made by the Cyber Kit (Apache-2.0) as a HAX site. Your own writing is yours.', 'Shipped to you'],
    ['HAX', 'Apache-2.0. The editor and themes load from HAX itself.', 'Used to edit and view'],
  ]
  if (plan.labs.includes('linux-files')) rows.push([`${TERMINAL.name} (lab 1)`, raw(`Apache-2.0, copied from ${esc(TERMINAL.repoWeb)}. Its Linux image bundles GPL-2.0 software (the kernel and BusyBox) and LGPL BIOS files: see ${ext(plan.kit.linuxSources, 'the source offer')}.`), 'Part of this Kit'])
  if (plan.labs.includes('crypto-basics')) rows.push(['CyberChef (lab 3)', 'Apache-2.0, by GCHQ: the official release, unchanged.', 'Part of this Kit'])
  if (plan.labs.includes('soc-ai')) rows.push(['SOC console (lab 4)', `Apache-2.0. Its guardrails, tools, prompt and practice data come from ${LAB.name} (Apache-2.0).`, 'Part of this Kit'])
  if (plan.docker) {
    rows.push(
      [LAB.name, 'Apache-2.0. The lab files come with this Kit as a zip.', 'You download it from the Kit'],
      ['Splunk Enterprise', 'Proprietary. You accept the Splunk General Terms during setup. New installs run a 60-day trial (500 MB a day); after that, Splunk Free turns off sign-in and roles.', 'Docker downloads it from Splunk'],
      ['Open WebUI', 'The Open WebUI License: BSD-3-Clause terms plus a clause that keeps its branding.', 'Docker downloads it'],
      ['Docker Desktop', 'Proprietary. Free for personal use, education and small businesses under Docker\'s terms.', 'You install it'],
    )
  }
  if (plan.ai === 'ollama') rows.push(['Ollama', 'MIT.', 'You install it'], ['qwen3-coder-next', 'Apache-2.0 model weights.', 'You download it'])
  if (plan.ai === 'openrouter') rows.push(['OpenRouter and the models it serves', 'Paid online services under their own terms. Your key, your account.', 'You sign up'])
  return h(
    p('What each tool is and where it comes from. The labs are part of this Kit; the services they talk to (your AI provider, and Splunk and Docker for the optional real lab) are not.'),
    table(['Tool', 'Licence or terms', 'How you get it'], rows, 'Licences'),
    plan.docker ? raw(`<p>Read the ${ext('https://www.splunk.com/en_us/legal/splunk-general-terms.html', 'Splunk General Terms')} before you accept them in setup.</p>`) : '',
  )
}
