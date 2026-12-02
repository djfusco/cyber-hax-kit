// The user guide's quick-fix table (docs/user-guide/user-guide.html in
// local-ai-cyberlab), plus problems found while testing the Kit end to end.

import { AI, LAB } from '../data/facts.js'
import { code, h, h2, note, p, table } from '../html.js'

export function troubleshootingPage(plan) {
  const local = plan.uses.ollama
  const cloud = plan.uses.openrouter
  const dockerLocal = plan.aiFor.docker === 'ollama'
  const parts = [p('Find the problem in the left column. If nothing here helps, run `make smoke` and note which check fails before you ask for help: it tells your instructor where to look.')]

  if (plan.docker) {
    parts.push(
      h2('Quick fixes'),
      table(['Problem', 'Try this'], [
        ['A lab web page will not load', '`make status`; if anything is not "healthy", run `make start`.'],
        [`No "${LAB.presetModelName}" model in the chat`, 'Click the model name at the top of the chat and search "cyberlab", or run `make start` (it re-creates the preset).'],
        ['The AI answers without tool-call boxes', `The wrong model is selected. Switch to ${LAB.presetModelName}.`],
        ['No models at all', dockerLocal ? 'Ollama is not running. Open the Ollama app, then reload the page.' : 'Check `OPENROUTER_API_KEY` and `DEFAULT_MODEL` in `.env`, then run `make start`.'],
        ['A Splunk search shows 0 results', `Set the time picker to **All time** (the data is dated ${LAB.dataDates}).`],
        ['The answer ends with "Tool-call iteration limit reached"', 'Ask a narrower question, or start a new chat.'],
        dockerLocal ? ['Working offline (Wi-Fi off)', 'Turn Wi-Fi off between questions, wait 30 seconds, reload the page, then run `make offline-check`.'] : ['`make offline-check` says it only applies to Ollama', 'That is expected: cloud AI needs the internet.'],
        ['Anything else', '`make smoke`, then read `docs/troubleshooting.md` in the lab folder.'],
      ], 'Quick fixes'),
      h2('Docker'),
      table(['Problem', 'Cause', 'Fix'], [
        ['`Cannot connect to the Docker daemon`', 'Docker Desktop is not running.', 'Open Docker Desktop and wait until it has started.'],
        ['`exec format error`, or Splunk is very slow to start', 'Rosetta is off.', 'Docker Desktop, Settings, General: turn on Rosetta for x86_64/amd64 emulation, then Apply & restart.'],
        ['Splunk keeps restarting or is killed', 'Docker has too little memory.', `Docker Desktop, Settings, Resources: at least ${LAB.dockerMemoryGb + 1} GB of memory.`],
        ['`port ... in use`', 'Another program or container uses a lab port.', 'Quit it, or stop the other container with `docker stop <name>`, then `make start`.'],
        ['`make smoke` fails only `mcp-server` after several runs in a row', 'The MCP server\'s repeat guard: the same search a third time within two minutes is refused (`repeated_query`).', 'Wait two minutes, then run `make smoke` once.'],
        ['You changed passwords in `.env` and now cannot sign in to Open WebUI', 'Open WebUI saves the admin account on its first start.', 'Put the old values back, or ask your instructor how to reset Open WebUI\'s data.'],
      ], 'Docker problems'),
    )
  }
  if (local || plan.labs.includes('linux-files') || plan.labs.includes('soc-ai')) {
    parts.push(
      h2('Ollama'),
      table(['Problem', 'Cause', 'Fix'], [
        ['`could not connect to ollama`', 'The Ollama app is not running.', 'Open the Ollama app (it lives in the menu bar).'],
        ['`model ... not installed`', 'The exact model tag is not downloaded.', `\`ollama pull ${AI.ollama.model}\`. Tags matter: \`:latest\` and \`:q4_K_M\` are different names.`],
        ['The model never calls tools', 'The model has no tool calling.', '`ollama show <model>` must list `tools` under Capabilities. Pick another model.'],
        ['Answers are very slow', 'The model is too big for the memory you have.', 'Close other apps, use a smaller model that supports tools, or switch to cloud AI.'],
        ['A lab in the Workbench (the terminal or the SOC console) cannot reach Ollama', 'Ollama only answers pages from your own computer, and some browsers block a page inside another page from reaching your computer.', `Run \`launchctl setenv OLLAMA_ORIGINS "${plan.kit.origin}"\`, then quit and reopen Ollama. In Chrome, allow the local network prompt. Still blocked? Open the lab with the link under it, in its own tab.`],
      ], 'Ollama problems'),
    )
  }
  if (cloud || plan.labs.includes('linux-files')) {
    parts.push(
      h2('OpenRouter'),
      table(['Problem', 'Cause', 'Fix'], [
        ['`401` or "key rejected"', 'The key is wrong, or was deleted.', 'Copy the key again, with nothing else on the line. Create a new one if needed.'],
        ['`402` or "insufficient credits"', 'The key\'s credit limit or your balance is used up.', 'Raise the limit on the key, or add credit.'],
        ['`No models provided` or a model not found', 'The model id is missing or misspelt.', `Use an exact id such as \`${AI.openrouter.model}\`. Never \`openrouter/auto\`.`],
        ['`429` (too many requests)', 'You are sending requests too fast.', 'Wait a minute, then ask again.'],
      ], 'OpenRouter problems'),
    )
  }
  parts.push(note('info', 'Asking for help', 'Copy the error text, the command you ran and the output of `make status`. Never include your `.env` file or any key.'))
  if (plan.docker) parts.push(p('Full table with causes: `docs/troubleshooting.md` in the lab folder. To read it in Terminal:'), code('less docs/troubleshooting.md'))
  return h(parts)
}
