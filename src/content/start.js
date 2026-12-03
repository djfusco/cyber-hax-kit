import { AI, SERVICES } from '../data/facts.js'
import { DOCKER_LAB, LAB_INFO } from '../kit.js'
import { aiPartsRows } from './know.js'
import { a, esc, h, h2, note, p, raw, table } from '../html.js'
import { labCards } from './catalog-pages.js'

const AI_SUMMARY = {
  ollama: `Local AI: ${AI.ollama.model} runs on your Mac with Ollama. Nothing you ask leaves your machine.`,
  openrouter: `Cloud AI: ${AI.openrouter.modelName} (${AI.openrouter.model}) through OpenRouter, with your own key. What you ask the AI, and the logs it reads, go to the provider.`,
  none: 'No AI for now. Every lab here works without it; you can add AI later.',
}

/** Which picture a plan uses (one PNG per variant, see scripts/render-diagrams.mjs). */
export const diagramKey = (plan) => `${plan.docker ? 'docker' : 'browser'}-${plan.uses.ollama ? 'ollama' : ''}${plan.uses.ollama && plan.uses.openrouter ? '+' : ''}${plan.uses.openrouter ? 'openrouter' : ''}${!plan.uses.ollama && !plan.uses.openrouter ? 'none' : ''}`

/** The picture of what runs where, as SVG (rendered to PNG for the site). */
export function diagramSvg(plan) {
  const cloud = plan.uses.openrouter
  const local = plan.uses.ollama
  const docker = plan.docker
  const box = (x, y, w, hh, title, lines, fill) =>
    `<g><rect x="${x}" y="${y}" width="${w}" height="${hh}" rx="12" fill="${fill}" stroke="#1e407c" stroke-width="2"/>` +
    `<text x="${x + 14}" y="${y + 28}" font-size="18" font-weight="700" fill="#001e44">${esc(title)}</text>` +
    lines.map((l, i) => `<text x="${x + 14}" y="${y + 54 + i * 22}" font-size="15" fill="#262626">${esc(l)}</text>`).join('') +
    '</g>'
  const parts = []
  parts.push(box(20, 20, 300, 170, 'Your browser', ['This Workbench (HAX) and', 'its labs: terminal, logs,', 'SOC console, CyberChef'], '#e4e5e7'))
  const laptopLines = []
  if (docker) laptopLines.push('Docker: Splunk, MCP server,', '  Open WebUI (all on 127.0.0.1)')
  if (local) laptopLines.push(`Ollama: ${AI.ollama.model}`)
  if (!laptopLines.length) laptopLines.push('Nothing to install:', 'every lab runs in', 'your browser')
  parts.push(box(360, 20, 340, 170, 'Your laptop', laptopLines, '#cfeceb'))
  if (cloud) parts.push(box(740, 20, 240, 170, 'The cloud', ['OpenRouter', AI.openrouter.modelName, 'with your own key'], '#fff6c7'))
  const width = cloud ? 1000 : 720
  const arrows = [
    '<line x1="320" y1="105" x2="356" y2="105" stroke="#1e407c" stroke-width="3" marker-end="url(#arrow)"/>',
    cloud ? '<line x1="700" y1="105" x2="736" y2="105" stroke="#1e407c" stroke-width="3" marker-end="url(#arrow)"/>' : '',
  ].join('')
  const title = 'What runs where'
  const desc = describeDiagram(plan)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 210" width="${width}" height="210" role="img" aria-labelledby="t d" font-family="Arial, Helvetica, sans-serif">
<title id="t">${esc(title)}</title><desc id="d">${esc(desc)}</desc>
<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#1e407c"/></marker></defs>
<rect width="100%" height="100%" fill="#ffffff"/>
${parts.join('\n')}
${arrows}
</svg>
`
}

export function describeDiagram(plan) {
  const s = ['Your browser runs this Workbench and every lab in it: the Linux terminal, the log extract, the SOC console and CyberChef.']
  if (plan.docker) s.push('For the optional real Splunk lab, your laptop also runs Splunk, the MCP server and Open WebUI in Docker, reachable only from your laptop.')
  if (plan.uses.ollama) s.push(`Your laptop also runs the AI model ${AI.ollama.model} with Ollama.`)
  if (plan.uses.openrouter) s.push(`The AI model ${AI.openrouter.modelName} runs in the cloud through OpenRouter, using your own key.`)
  return s.join(' ')
}

export function startPage(plan) {
  const skills = plan.labs.filter((id) => LAB_INFO[id].kind === 'skill')
  const missions = plan.labs.filter((id) => LAB_INFO[id].kind === 'mission')
  const usesAi = plan.uses.ollama || plan.uses.openrouter
  const skipped = plan.skipped.length
    ? note('warning', 'Left out for this computer', h(plan.skipped.map((s) => { const info = LAB_INFO[s.id] || DOCKER_LAB; return p(`${info.label}: ${s.reason}`) })))
    : ''
  return h(
    p('Pick a lab and open it. Everything you need for that lab is on its page: the lab itself is at the top. Your results are saved in this browser as you go.'),
    usesAi ? raw(`<p>Using AI? Set it up once in ${a('ai-settings', 'AI settings')} (it takes a minute). Every lab also works without it.</p>`) : '',
    skills.length ? h(h2(missions.length ? 'Skills: start here' : 'Your skills'), labCards(skills)) : '',
    missions.length ? h(h2(skills.length ? 'Missions: when you are ready' : 'Your missions'), labCards(missions)) : '',
    plan.labs.length ? '' : p('This Workbench has no labs yet. Make another one with the Cyber Kit and pick some.'),
    skipped,
    h2('Also in your Workbench'),
    raw(`<ul>
  <li>${a('my-progress', 'My progress')}: your results in every lab, to download and keep.</li>
  <li>${a('my-notebook', 'My notebook')}: write your notes and findings here.</li>
  <li>${a('help', 'Help')}: fixes when something does not work, and background reading.</li>
</ul>`),
  )
}

/** What the person chose and what runs where (under Help). */
export function aboutPage(plan) {
  const os = { macos: 'macOS', windows: 'Windows', linux: 'Linux', chromeos: 'ChromeOS' }[plan.answers.os]
  const machine = `${os}, ${plan.answers.memoryGb} GB of memory${plan.answers.os === 'macos' ? (plan.answers.appleSilicon ? ', Apple Silicon' : ', Intel') : ''}`
  return h(
    p('This is your **Workbench**, a HAX site the Cyber Kit made for you. You can edit any page, add pages and write in it.'),
    table(['Choice', 'Your answer'], [
      ['Computer', machine],
      ...aiPartsRows(plan).map(([part, ai]) => [part, ai]),
      ...(aiPartsRows(plan).length ? [] : [['AI', AI_SUMMARY.none]]),
      ['Labs', plan.labs.length ? plan.labs.map((id) => LAB_INFO[id].title).join(', ') : 'None yet'],
    ], 'Your choices'),
    h2('What runs where'),
    raw(`<media-image source="files/what-runs-where.png" alt="${esc(describeDiagram(plan))}" caption="What runs where for your choices."></media-image>`),
    table(['Lab', 'Where it runs'], plan.labs.map((id) => [LAB_INFO[id].title, LAB_INFO[id].runs]), 'Your labs'),
    plan.docker ? h(
      h2('Links for the real Splunk lab'),
      raw('<ul>'),
      SERVICES.filter((s) => ['openwebui', 'splunk-web'].includes(s.id)).map((s) => raw(`<li>${a(s.url, s.name)}: works after setup, only on your laptop</li>`)),
      raw(`<li>${a(plan.kit.dockerZip, 'The lab files (zip)')}</li>`),
      raw('</ul>'),
    ) : '',
    note('tip', 'Your Workbench stays yours', 'The Kit built this site in your browser. Nothing you typed into the Kit was sent anywhere. Save your Workbench from HAX (or keep the downloaded zip) so you do not lose your notes.'),
  )
}
