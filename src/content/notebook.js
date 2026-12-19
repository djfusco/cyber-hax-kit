// My notebook: the page the person writes in. Reflection prompts are
// matched to novices (summarise, give an example), per hax-reflection-prompts.

import { LAB, TERMINAL } from '../data/facts.js'
import { LAB_INFO } from '../kit.js'
import { EXERCISES } from '../data/exercises.js'
import { KIT_LICENSE } from '../kit-supplier.js'
import { esc, ext, h, h2, h3, note, p, raw, table } from '../html.js'

const write = (prompt) => h(h3(prompt), p('Write here.'))

/** One page for all the person's notes: a section per lab, then the portfolio. */
export function notebookPage(plan) {
  return h(
    p('This page is yours. Click **Edit** in HAX and write over the "Write here." lines.'),
    note('warning', 'No secrets in your notebook', 'Never paste a password, an API key or your .env file here. Copy commands and findings, not credentials.'),
    plan.labs.map((id) => h(h2(LAB_INFO[id].title), labNotebook(id))),
    h2('My portfolio'),
    portfolioPage(plan),
  )
}

function labNotebook(labId) {
  const shared = [
    write('What I was asked to do'),
    write('What I did (the commands or steps, in order)'),
    write('What I found'),
    write('The evidence for each finding'),
  ]
  const extra = {
    'dispatch-bin': [write('Which command told me the file type, and how I knew'), write('One thing I would check next')],
    'log-reading': [write('My timeline (time, host, account, what happened)'), write('Lines that looked suspicious but were normal, and why')],
    'crypto-basics': [write('Encoding, hashing and encryption in my own words'), write('One place I have seen each of them')],
    'suspicious-account': [
      write('The AI analyst\'s findings'),
      raw('<h3>My findings compared with the AI\'s</h3>'),
      table(['Finding', 'I found it (Reading logs by eye)', 'The AI found it', 'I checked the evidence'], [['', '', '', ''], ['', '', '', ''], ['', '', '', '']], 'Comparison'),
      write('Where the AI was wrong, missed something, or was tricked'),
    ],
  }
  return h(shared, extra[labId] || [], write('One thing I am still unsure about'))
}

function portfolioPage(plan) {
  return h(
    p('A short page you could show someone: what you can do now, and the proof. Fill it in when you finish your labs.'),
    write('What I can do now'),
    p('For each skill, say where your notes above show it.'),
    table(['Skill', 'Evidence (in my notes)'], plan.labs.map((id) => [LAB_INFO[id].title, '']), 'Skills and evidence'),
    write('The finding I am proudest of, and how I verified it'),
    write('What I would learn next'),
  )
}

export function licensesPage(plan) {
  const rows = [
    ['This site', `Made by the ${plan.kitName || 'Cyber Kit'} (Apache-2.0) as a HAX site. Your own writing is yours.`, 'Shipped to you'],
    ['HAX', 'Apache-2.0. The editor and themes load from HAX itself.', 'Used to edit and view'],
  ]
  // the editable exercises: the site carries the lab elements as its own code
  if ((plan.exercises || []).length) rows.push(['The lab elements (custom/build/custom.es6.js)', raw(`${ext(KIT_LICENSE.url, 'Apache-2.0').value}, from ${ext('https://github.com/djfusco/cyber-hax-kit', 'the Cyber Kit').value}: &lt;cyber-lab&gt;, &lt;cyber-lab-goal&gt;, &lt;cyber-lab-settings&gt; and &lt;lab-embed&gt;.`), 'Carried by this site'])
  if (plan.parts.terminal) rows.push([`${TERMINAL.name} (the terminal)`, raw(`Apache-2.0, copied from ${esc(TERMINAL.repoWeb)}. Its Linux image bundles GPL-2.0 software (the kernel and BusyBox) and LGPL BIOS files: see ${ext(plan.kit.linuxSources, 'the source offer')}.`), 'Part of this Kit'])
  if (plan.labs.includes('crypto-basics')) rows.push(['CyberChef', 'Apache-2.0, by GCHQ: the official release, unchanged.', 'Part of this Kit'])
  if (plan.parts.soc) rows.push(['SOC console', `Apache-2.0. Its guardrails, tools, prompt and practice data come from ${LAB.name} (Apache-2.0).`, 'Part of this Kit'])
  if (plan.docker) {
    rows.push(
      [LAB.name, 'Apache-2.0. The lab files come with this Kit as a zip.', 'You download it from the Kit'],
      ['Splunk Enterprise', 'Proprietary. You accept the Splunk General Terms during setup. New installs run a 60-day trial (500 MB a day); after that, Splunk Free turns off sign-in and roles.', 'Docker downloads it from Splunk'],
      ['Open WebUI', 'The Open WebUI License: BSD-3-Clause terms plus a clause that keeps its branding.', 'Docker downloads it'],
      ['Docker Desktop', 'Proprietary. Free for personal use, education and small businesses under Docker\'s terms.', 'You install it'],
    )
  }
  if (plan.labs.includes('tcp-handshake-wireshark')) {
    rows.push(
      ['The handshake capture (tcp-handshake.pcap)', 'Apache-2.0. Made by a script in the Kit, with documentation addresses only.', 'You download it from the Kit'],
      ['Wireshark', 'GPL-2.0 or later, by the Wireshark Foundation. It is not part of this site or the Kit: the lab only links to it.', 'You install it'],
    )
  }
  if (plan.uses.ollama) rows.push(['Ollama', 'MIT.', 'You install it'], ['qwen3-coder-next', 'Apache-2.0 model weights.', 'You download it'])
  if (plan.uses.openrouter) rows.push(['OpenRouter and the models it serves', 'Paid online services under their own terms. Your key, your account.', 'You sign up'])
  // each exercise's lineage (catalog/**/lineage.json): where it came from and its license
  const credits = (plan.exercises || []).map((id) => {
    const lineage = EXERCISES[id].lineage
    // newest first: this exercise, then what it was built on
    const one = (e) => `${ext(e.source, e.title).value}, by ${esc(e.author.name)}, ${ext(e.license.url, e.license.id).value}`
    return [LAB_INFO[id].title, raw([...lineage].reverse().map(one).join('; built on '))]
  })
  return h(
    p('What each tool is and where it comes from. The labs are part of this Kit; the services they talk to (your AI provider, and Splunk and Docker for the optional real lab) are not.'),
    table(['Tool', 'Licence or terms', 'How you get it'], rows, 'Licences'),
    credits.length ? h(h2('The labs on these pages'), p('Each lab below is an exercise you can edit in HAX. Where it came from, and its licence:'), table(['Lab', 'Source and licence'], credits, 'Lab credits')) : '',
    plan.docker ? raw(`<p>Read the ${ext('https://www.splunk.com/en_us/legal/splunk-general-terms.html', 'Splunk General Terms')} before you accept them in setup.</p>`) : '',
  )
}
