import { AI, AUDIT_TAIL, LAB, MAKE, SCENARIOS, SERVICES } from '../data/facts.js'
import { LAB_INFO } from '../kit.js'
import { a, code, collapse, h, h2, note, p, raw, table, ul } from '../html.js'

export function controlsPage(plan) {
  const services = SERVICES.filter((s) => !s.provider || s.provider === plan.ai)
  const m = MAKE
  return h(
    p(`Everything you need day to day, in one place. Run the commands in Terminal inside the lab folder (\`cd ~/${LAB.folder}\`). These links only work on your laptop, and only while the lab is running.`),
    h2('Open the services'),
    table(['Service', 'Link', 'A healthy answer'], services.map((s) => [s.name, a(s.url, s.url), `\`${s.expect}\``]), 'Lab services'),
    p('Splunk Web: sign in as `admin` with `SPLUNK_ADMIN_PASSWORD` from `.env`. Open WebUI: sign in with `WEBUI_ADMIN_EMAIL` and `WEBUI_ADMIN_PASSWORD`.'),
    note('tip', 'Searching in Splunk Web', `The practice data is dated ${LAB.dataDates}. Set the time picker to **All time**, or you will see 0 results.`),
    h2('Start, stop and check'),
    table(['Command', 'What it does'], [m.start, m.stop, m.status, m.smoke, m.logs].map((c) => [`\`${c.cmd}\``, c.does]), 'Everyday commands'),
    h2('Switch scenarios'),
    p('Splunk holds one scenario at a time. To change it, delete the loaded data, then load another:'),
    code('make reset\nmake ingest SCENARIO=unusual-outbound'),
    p('`make reset` asks you to type `cyberlab` to confirm. Your chats in Open WebUI are kept.'),
    table(['Scenario', 'Incident?', 'The story'], SCENARIOS.map((s) => [`\`${s.id}\``, s.incident ? 'Yes' : 'No', s.story]), 'Scenarios'),
    h2('Watch the audit log'),
    p(`Every tool call the AI makes is written to \`${LAB.auditLog}\`. Watch it in a second Terminal window while you chat with the analyst:`),
    code(AUDIT_TAIL),
    p('Each line shows the time, what happened (`tool_call`, `query_validated`, `tool_result` or `tool_error`), the tool, and the search that actually ran or the reason it was refused. Press Ctrl+C to stop watching.'),
    collapse('Show every field instead', code(`tail -f ${LAB.auditLog} | jq .`)),
    h2('Change the AI model'),
    p(`Edit \`DEFAULT_MODEL\` in \`.env\` (open it with \`open -e .env\`), save, then run \`make start\`. The ${LAB.presetModelName} preset is rebuilt on the new model.`),
    ul([
      plan.ai === 'ollama' ? `Ollama: pull the model first (\`ollama pull <model>\`) and check \`ollama show <model>\` lists \`tools\`.` : `OpenRouter: use an exact model id that supports tools, such as \`${AI.openrouter.model}\`.`,
      'To switch between local and cloud AI, change `AI_PROVIDER` too (`ollama` or `openrouter`), and set `OPENROUTER_API_KEY` for cloud.',
    ]),
    plan.ai === 'ollama' ? h(h2('Working offline'), p(`With local AI the lab works with Wi-Fi off. To check every hop, turn Wi-Fi off, wait 30 seconds, reload the page, then run \`${m.offline.cmd}\`.`)) : '',
    plan.labs.includes('suspicious-account') ? raw(`<p>Next: ${a('missions/suspicious-account', LAB_INFO['suspicious-account'].label)}.</p>`) : '',
  )
}
