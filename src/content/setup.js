// "Real Splunk lab": a numbered checklist written for the student's exact
// choices, with the expected output at each step and what to do when it does
// not match. Every command and expected line comes from the lab's scripts
// (local-ai-cyberlab scripts/*.sh, scripts/*.py) via facts.js.

import { AI, CLI_TOOLS, LAB, SCENARIOS, TOOLS } from '../data/facts.js'
import { code, collapse, ext, h, h2, note, p, raw, steps, ul } from '../html.js'

/** Download the lab from this Kit (labs/soc-docker), unpack it and go into it. */
export function downloadCommand(kit) {
  return `cd ~\ncurl -fLO ${kit.dockerZip}\nunzip -q ${LAB.folder}.zip\ncd ${LAB.folder}`
}

const expect = (text) => h(p('**You should see** something like:'), code(text))
const ifNot = (items) => collapse('If it does not match', ul(items))

export function setupIndex(plan) {
  const local = plan.ai === 'ollama'
  return h(
    p(`These pages set up ${LAB.name} on your Mac for **${AI[plan.ai].label}**. Follow them in order, one step at a time. Each step shows what you should see, and what to do if you see something else.`),
    h2('What you need'),
    ul([
      `macOS on Apple Silicon (an M-series Mac). Your Workbench was made for ${plan.answers.memoryGb} GB of memory.`,
      `About ${LAB.diskFreeGb} GB of free disk space${local ? `, plus ${AI.ollama.modelSizeGb} GB for the AI model` : ''}.`,
      'An internet connection while you set up (Docker downloads about 3 GB).',
      local ? 'About an hour the first time, most of it waiting for downloads.' : 'About 30 to 45 minutes the first time, most of it waiting for downloads.',
      plan.ai === 'openrouter' ? 'An OpenRouter account and a payment method (you will set a small credit limit).' : '',
    ].filter(Boolean)),
    h2('The three parts'),
    ul([
      '**Install the tools**: Docker Desktop' + (local ? ', Ollama and the AI model.' : ' and your OpenRouter key.'),
      '**Get the lab and configure it**: download the lab, create its settings file, check your Mac.',
      '**Start and check it**: start everything, load the practice data, and run the health checks until you see 6/6.',
    ]),
    note('tip', 'Commands go in Terminal', 'Open the Terminal app (Applications, then Utilities). Each grey box has a copy button: copy it, paste it into Terminal and press Return. Lines that start with # are comments.'),
  )
}

export function setupInstall(plan) {
  const local = plan.ai === 'ollama'
  const list = []
  list.push({
    title: 'Check the command-line tools',
    body: h(
      p('Run this. It prints the name of any tool that is missing, and nothing else:'),
      code(`for t in ${CLI_TOOLS.join(' ')}; do command -v $t >/dev/null || echo "missing: $t"; done`),
      p('**You should see** no output at all, or only `missing: docker` (you install Docker in the next step).'),
      ifNot([
        '`missing: git`, `make` or `python3`: run `xcode-select --install`, accept the dialog, wait for it to finish, then run the check again.',
        raw(`<code>missing: jq</code>: install ${ext(TOOLS.homebrew.url, 'Homebrew')}, then run <code>brew install jq</code>.`),
      ]),
    ),
  })
  list.push({
    title: 'Install and set up Docker Desktop',
    body: h(
      raw(`<p>Download ${ext(TOOLS.dockerDesktop.url, 'Docker Desktop for Mac (Apple Silicon)')}, install it, and open it once so it finishes starting (the whale icon in the menu bar stops animating).</p>`),
      p('Then open Docker Desktop **Settings**:'),
      ul([
        '**General**: turn on **Use Rosetta for x86_64/amd64 emulation on Apple Silicon**. Splunk only publishes Intel images, and Rosetta runs them fast.',
        `**Resources**: set **Memory** to at least ${LAB.dockerMemoryGb + 1} GB.`,
        'Click **Apply & restart**.',
      ]),
      p('Check it from Terminal:'),
      code('docker version --format "{{.Server.Version}}"\ndocker compose version'),
      expect('29.9.3\nDocker Compose version v5.7.0'),
      p('Your version numbers can be newer.'),
      ifNot(['`Cannot connect to the Docker daemon`: Docker Desktop is not running. Open it and wait for it to finish starting.', '`command not found: docker`: quit Terminal and open it again after installing Docker Desktop.']),
    ),
  })
  if (local) {
    list.push({
      title: 'Install Ollama and download the AI model',
      body: h(
        raw(`<p>Download and install ${ext(AI.ollama.download, 'Ollama for macOS')}, then open the Ollama app. It runs in the menu bar; the lab never starts or stops it.</p>`),
        p(`Download the model (${AI.ollama.modelSizeGb} GB, so this takes a while):`),
        code(`ollama pull ${AI.ollama.model}`),
        p('Then check that it can use tools:'),
        code(`ollama show ${AI.ollama.model}`),
        p('**You should see** a **Capabilities** section that lists both `completion` and `tools`.'),
        ifNot([
          '`could not connect to ollama`: open the Ollama app and try again.',
          '`tools` is missing: this model cannot search Splunk for you. Use the model named above, or another model that lists `tools` (see the AI choices page).',
        ]),
        note('info', 'Using a different model', `Any Ollama model whose Capabilities list "tools" can work. Pull it, then put its exact name (for example the text before the size in "ollama list") in DEFAULT_MODEL in the next part. Smaller models are faster but miss more evidence.`),
      ),
    })
  } else {
    list.push({
      title: 'Create your OpenRouter key',
      body: h(
        raw(`<p>Sign in at OpenRouter and open ${ext(AI.openrouter.keysUrl, 'the API keys page')}. Create a key and <strong>set a credit limit</strong> on it (a few dollars is plenty for this lab).</p>`),
        p('Copy the key somewhere safe for the next part. It starts with `sk-or-`. You will paste it into one file on your laptop and nowhere else.'),
        note('warning', 'Your key is a password', 'Never paste the key into your Workbench, a chat, a screenshot or a shared file. If that happens, delete the key at OpenRouter and create a new one.'),
      ),
    })
  }
  return h(p('Part 1 of 3.'), steps(list))
}

export function setupConfigure(plan) {
  if (!plan.kit) throw new Error('setupConfigure needs plan.kit')
  const local = plan.ai === 'ollama'
  const list = []
  list.push({
    title: 'Download the lab',
    body: h(
      p('The lab comes with this Kit, as a zip. Download it and unpack it in your home folder:'),
      code(downloadCommand(plan.kit)),
      p('**You should see** no output from these commands (curl shows a short progress line). Then `ls` shows `Makefile`, `docker-compose.yml` and the other lab files.'),
      p(`Every lab command from now on is run inside this folder. If you open a new Terminal window, run \`cd ~/${LAB.folder}\` first.`),
      ifNot(['`curl: (22) ... 404`: the address is wrong; copy the command again from this page.', '`replace local-ai-cyberlab/...? [y]es, [n]o`: you unpacked it before. Type `n`, then `cd ~/' + LAB.folder + '` and go on, or move the old folder away first to start fresh.']),
    ),
  })
  list.push({
    title: 'Create the settings file (.env)',
    body: h(
      code('make env'),
      p('It shows a link to the Splunk General Terms and asks `Have you read and do you accept them? [y/N]`. Read them, then type `y` and press Return.'),
      expect('Splunk licence/terms acceptance recorded in .env (ACCEPT_SPLUNK_TERMS=1)\nCreated .env with random secrets (mode 600).'),
      p('The file `.env` now holds random passwords made just for your laptop. Git ignores it, so it is never shared.'),
      ifNot(['`.env already exists - leaving it untouched`: you ran this before. That is fine; go on.', 'You typed `n`: delete the file with `rm .env` and run `make env` again.']),
    ),
  })
  if (local) {
    list.push({
      title: 'Check the AI settings',
      body: h(
        p('Local Ollama is the default, so there is nothing to change. Check it:'),
        code("grep -E '^(AI_PROVIDER|DEFAULT_MODEL)=' .env"),
        expect(`AI_PROVIDER=ollama\nDEFAULT_MODEL=${AI.ollama.model}`),
        p('To use a different Ollama model, open the file with `open -e .env` and change the `DEFAULT_MODEL` line to the model\'s exact name. Save and close.'),
      ),
    })
  } else {
    list.push({
      title: 'Choose OpenRouter in .env',
      body: h(
        p('Open the file in TextEdit:'),
        code('open -e .env'),
        p('Find the **AI provider** section. Lines that start with `#` are notes: leave them alone. Change the three lines that do **not** start with `#` so they read as follows, with your own key after the `=` (no spaces, no quotes):'),
        code(`AI_PROVIDER=openrouter\nOPENROUTER_API_KEY=<paste your key here>\nDEFAULT_MODEL=${AI.openrouter.model}`),
        p('Save (Command+S) and close TextEdit. Then check the two lines that are not secret:'),
        code("grep -E '^(AI_PROVIDER|DEFAULT_MODEL)=' .env"),
        expect(`AI_PROVIDER=openrouter\nDEFAULT_MODEL=${AI.openrouter.model}`),
        ifNot(['Nothing printed: the lines were not saved. Open the file again and check there is no space before `AI_PROVIDER`.', 'Extra words after `openrouter` (for example `AI_PROVIDER=openrouter  cloud model...`): you edited a note line. Put the `#` back at its start and change the line that reads `AI_PROVIDER=ollama` instead.', 'TextEdit added a .rtf or .txt extension: choose Format, then Make Plain Text, and save as `.env` again.']),
        note('info', 'A different cloud model', 'Any OpenRouter model that supports tools can work. Use its exact id in DEFAULT_MODEL, never openrouter/auto.'),
      ),
    })
  }
  list.push({
    title: 'Check your Mac',
    body: h(
      code('make preflight'),
      p('It checks your Mac, Docker, Rosetta, the lab\'s ports and your AI provider. It changes nothing. Each line starts with OK, WARN or FAIL.'),
      expect(local
        ? `== Ollama\n  OK    Ollama 0.40.18 on 127.0.0.1:11434\n  OK    model ${AI.ollama.model} supports native tool calling (completion,tools)\n\nPreflight passed.`
        : `== OpenRouter (AI_PROVIDER=openrouter)\n  OK    OpenRouter key accepted\n  OK    model ${AI.openrouter.model} supports tool calling\n\nPreflight passed.`),
      p('`Preflight passed (with warnings).` is also fine. Fix every FAIL before you go on.'),
      ifNot([
        '`FAIL  Docker daemon not reachable`: open Docker Desktop and wait for it to start.',
        '`WARN  Rosetta not detected`: turn on the Rosetta setting in Docker Desktop (Part 1).',
        '`FAIL  port 3000 in use by ...`: another program uses a lab port. Quit it (or stop its container), then run preflight again.',
        local ? '`FAIL  model ... not installed`: run the `ollama pull` command from Part 1.' : '`FAIL  OpenRouter rejected the key`: copy the key again into `.env`, with nothing else on that line.',
        local ? '`FAIL  Ollama not reachable`: open the Ollama app.' : '`FAIL  model ... is not an OpenRouter model id`: check the spelling of DEFAULT_MODEL.',
      ]),
    ),
  })
  return h(p('Part 2 of 3.'), steps(list))
}

export function setupStart(plan) {
  const local = plan.ai === 'ollama'
  const primary = SCENARIOS[0].id
  const list = [
    {
      title: 'Run the one-time setup',
      body: h(
        code('make setup'),
        p(`This runs the checks again, makes certificates, installs the lab's Python tools, downloads Splunk (about ${LAB.splunkImageSizeGb} GB) and Open WebUI, builds the MCP server, starts everything and creates the practice data. The first start of Splunk takes ${LAB.firstStartSeconds} seconds after the download, longer on a slow connection.`),
        expect([
          'Waiting for Splunk (first start can take several minutes under emulation) ....... healthy',
          `[bootstrap] created service account '${LAB.serviceAccount}'`,
          '[bootstrap] MCP account OK: roles=[\'cyberlab_mcp\'] searchable indexes=... _internal blocked',
          `[openwebui] AI provider: ${plan.ai} (model ${AI[plan.ai].model})`,
          `[openwebui] default + pinned model for new chats: ${LAB.presetModelId}`,
          '...',
          "Setup complete. Next: 'make ingest' to load the primary scenario, then open http://localhost:3000",
        ].join('\n')),
        ifNot([
          'It stops at `Preflight FAILED.`: go back to "Check your Mac" in Part 2.',
          '`SPLUNK_START_ARGS not set in .env`: you did not accept the Splunk terms. Run `rm .env`, then `make env` again and type `y`. If you use OpenRouter, redo the .env edit too.',
          `\`base model ... not visible from Open WebUI\`: ${local ? 'Ollama is not running or the model is not pulled. Open Ollama, check `ollama list`, then run `make start`.' : 'check OPENROUTER_API_KEY and DEFAULT_MODEL in .env, then run `make start`.'}`,
          'It seems stuck at "Waiting for Splunk": wait up to 15 minutes on the first start. If it then fails, see Troubleshooting.',
        ]),
      ),
    },
    {
      title: 'Load the practice data',
      body: h(
        code('make ingest'),
        p(`This loads the main scenario, \`${primary}\`, into Splunk.`),
        expect(`[ingest] sent 10002 events for ${primary} (lab02) in 4.2s; verifying ...\n[ingest] OK  ${primary}: expected {'linux_secure': 6002, 'cyberlab:firewall': 2500, 'access_combined': 1500} indexed {...}`),
        ifNot(['`SKIP ... already indexed`: it was loaded before. That is fine.', '`REFUSED: index already contains other dataset(s)`: another scenario is loaded. See "Switch scenarios" on My lab\'s controls.']),
      ),
    },
    {
      title: 'See what is running',
      body: h(
        code('make status'),
        expect([
          '== Endpoints',
          '  Open WebUI                   200 http://localhost:3000',
          '  Splunk Web                   200 http://localhost:8000',
          '  Splunk REST (TLS, lab CA)    401 https://localhost:8089 (401 = up, auth required)',
          '  Splunk HEC (TLS, lab CA)     HEC is healthy',
          '  MCP server                   ok http://localhost:8001/mcp (bearer token)',
          local ? '  Ollama (host)                0.40.18' : `  AI provider                  openrouter (${AI.openrouter.model})`,
          '== Indexed data',
          `[status] lab02 (${primary}): 10002 events ...`,
        ].join('\n')),
        p('`401` for Splunk REST is correct: it means "up, but sign in first".'),
        ifNot(['A container is not `(healthy)` or a line shows `000`: run `make start` and check again.']),
      ),
    },
    {
      title: 'Run the health checks',
      body: h(
        code('make smoke'),
        expect([
          local ? `  PASS  ollama  Ollama 0.40.18, ${AI.ollama.model} capabilities=['completion', 'tools']` : `  PASS  openrouter  key valid (...), ${AI.openrouter.model} supports tools`,
          `  PASS  splunk-rest-tls  user=${LAB.serviceAccount} roles=['${LAB.serviceAccount}'] cyberlab events=10002`,
          '  PASS  splunk-hec-tls  HEC is healthy',
          "  PASS  mcp-server  auth enforced, tools=[...5 tools...], search sid=..., '| delete' rejected",
          `  PASS  open-webui  ... models incl. ${LAB.presetModelId}; tool server:mcp:splunk registered`,
          local ? '  PASS  docker->host ollama  {"version":"0.40.18"}' : '  PASS  docker->openrouter  openrouter.ai reachable from the container (HTTP 200)',
          '',
          '6/6 checks passed',
        ].join('\n')),
        p('**6/6 checks passed** means your lab is ready. Note the `\'| delete\' rejected` part: the MCP server refused a destructive search, which is exactly what it should do.'),
        ifNot(['Any FAIL: run `make status`, then look up the check\'s name on the Troubleshooting page.', '`FAIL  mcp-server` right after running `make smoke` several times in a row: the MCP server refuses the same search a third time within two minutes (`repeated_query` in the audit log). That is a guardrail working. Wait two minutes and run `make smoke` once.']),
      ),
    },
    {
      title: 'Open the AI analyst',
      body: h(
        p('Open http://localhost:3000 in your browser. Sign in with the email and password from your `.env` file. Print them with:'),
        code("grep -E '^WEBUI_ADMIN_(EMAIL|PASSWORD)=' .env"),
        p(`Pick **${LAB.presetModelName}** at the top of the chat (it should already be selected) and ask: "What indexes and data sources are available in Splunk?" You should see tool-call boxes appear before the answer.`),
        note('success', 'You are set up', 'Go to My lab\'s controls for the day-to-day commands, and to the suspicious account mission to start investigating.'),
      ),
    },
  ]
  return h(p('Part 3 of 3.'), steps(list))
}
