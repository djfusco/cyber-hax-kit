// Facts the Kit prints into site pages and config files.
//
// Every port, command, model id, price and limit a student sees comes from this
// file, never from a model (PRAW: "Facts Come From the Data, Not the Model").
// Each block says where it was taken from, so an instructor can re-check it
// when the lab or a price changes.

// Source: local-ai-cyberlab docker-compose.yml, scripts/status.sh, README.md
export const LAB = {
  name: 'Local AI Cyberlab',
  repoHttps: 'https://github.com/djfusco/local-ai-cyberlab.git',
  // A branch to clone instead of main ('' = main). OpenRouter support and
  // `make env` were merged to main on 30 November 2026.
  branch: '',
  repoWeb: 'https://github.com/djfusco/local-ai-cyberlab',
  folder: 'local-ai-cyberlab',
  composeProject: 'cyberlab',
  index: 'cyberlab',
  serviceAccount: 'cyberlab_mcp',
  adminEmailDefault: 'admin@cyberlab.local',
  presetModelName: 'Cyberlab SOC Analyst',
  presetModelId: 'cyberlab-soc-analyst',
  splunkImage: 'splunk/splunk:10.6.1',
  openWebuiImage: 'ghcr.io/open-webui/open-webui:v0.13.3',
  splunkImageSizeGb: 1.9,
  diskFreeGb: 20,
  dockerMemoryGb: 7,
  firstStartSeconds: '60 to 90',
  dataDates: '16 to 22 November 2026',
  auditLog: 'logs/mcp-audit.jsonl',
}

// Every published port binds to 127.0.0.1 (docker-compose.yml). Ollama runs on
// the Mac itself, not in Docker.
export const SERVICES = [
  { id: 'openwebui', name: 'Open WebUI (chat with the AI analyst)', url: 'http://localhost:3000', port: 3000, bind: '127.0.0.1', where: 'docker', expect: '200' },
  { id: 'splunk-web', name: 'Splunk Web (search the logs yourself)', url: 'http://localhost:8000', port: 8000, bind: '127.0.0.1', where: 'docker', expect: '200' },
  { id: 'splunk-rest', name: 'Splunk REST API (used by the MCP server)', url: 'https://localhost:8089', port: 8089, bind: '127.0.0.1', where: 'docker', expect: '401 = up, sign-in required' },
  { id: 'splunk-hec', name: 'Splunk HTTP Event Collector (loads the data)', url: 'https://localhost:8088', port: 8088, bind: '127.0.0.1', where: 'docker', expect: 'HEC is healthy' },
  { id: 'mcp', name: 'MCP server health check', url: 'http://localhost:8001/healthz', port: 8001, bind: '127.0.0.1', where: 'docker', expect: '{"status":"ok"}' },
  { id: 'ollama', name: 'Ollama (local AI, runs on your Mac)', url: 'http://localhost:11434', port: 11434, bind: '127.0.0.1', where: 'host', expect: 'Ollama is running', provider: 'ollama' },
]

// Source: local-ai-cyberlab Makefile, scripts/ingest.py
export const SCENARIOS = [
  { id: 'suspicious-account', dataset: 'lab02', incident: true, story: 'Password guessing against a bastion host, a stolen login, a move to another server, sudo use and a large upload.' },
  { id: 'unusual-outbound', dataset: 'lab03', incident: true, story: 'A build server quietly calls out to a rare external host every few minutes, then uploads a lot of data.' },
  { id: 'suspicious-web', dataset: 'lab04', incident: true, story: 'A scanner probes the web server, tries SQL injection and path traversal, and downloads an exposed backup.' },
  { id: 'baseline', dataset: 'lab01', incident: false, story: 'Normal activity only. Practise telling normal from suspicious.' },
  { id: 'benign-anomalies', dataset: 'lab05', incident: false, story: 'Things that look odd but are explained: an authorised scan, a maintenance window, an extra-large backup.' },
]

export const MAKE = {
  preflight: { cmd: 'make preflight', does: 'Checks your Mac, Docker, ports and AI provider. Changes nothing.' },
  setup: { cmd: 'make setup', does: 'One-time setup: secrets, certificates, Python tools, images, first start, practice data.' },
  start: { cmd: 'make start', does: 'Starts the lab (your data and chats are kept).' },
  stop: { cmd: 'make stop', does: 'Stops the lab containers. Data is kept. Ollama is left alone.' },
  status: { cmd: 'make status', does: 'Shows containers, endpoints and what data is loaded.' },
  smoke: { cmd: 'make smoke', does: 'Runs 6 health checks. You want 6/6 checks passed.' },
  logs: { cmd: 'make logs', does: 'Follows the container logs (Ctrl+C to stop).' },
  reset: { cmd: 'make reset', does: 'Deletes the loaded log data from Splunk so you can load a different scenario. Asks you to type cyberlab first.' },
  ingest: { cmd: 'make ingest SCENARIO=<name>', does: 'Loads one scenario into Splunk.' },
  offline: { cmd: 'make offline-check', does: 'Checks every hop with Wi-Fi off (local Ollama only).' },
}

export const AUDIT_TAIL = "tail -f logs/mcp-audit.jsonl | jq -r '[.ts[11:19], .event, .tool, (.executed_query // .error_code // \"\")] | join(\"  \")'"

// Source: local-ai-cyberlab mcp-server/server.py
export const MCP_TOOLS = [
  { name: 'list_indexes', does: 'Lists the indexes the analyst may search, with event counts.' },
  { name: 'list_sourcetypes', does: 'Lists the kinds of log data, with counts and first and last times.' },
  { name: 'search_splunk', does: 'Runs a Splunk search (SPL) that the AI writes, after the guardrails check it.' },
  { name: 'get_sample_events', does: 'Returns up to 20 raw events of one kind, so the AI can see the format.' },
  { name: 'get_field_summary', does: 'Summarises the fields in one kind of log: types, coverage and top values.' },
]
export const MCP_LIMITS = { softBudget: 12, hardBudget: 18, maxResults: 500, maxQueryLength: 4000, searchTimeoutSeconds: 60 }

export const SOURCETYPES = [
  { name: 'linux_secure', what: 'Logins, sudo and account changes from Linux servers' },
  { name: 'cyberlab:firewall', what: 'Firewall connections (key=value pairs)' },
  { name: 'access_combined', what: 'Web server requests' },
]

// AI choices. Model ids are pinned (never openrouter/auto).
// Source: local-ai-cyberlab .env.example; OpenRouter
// /api/v1/models checked 2026-11-30 (price per token: 0.0000001 in, 0.0000005 out).
export const AI = {
  ollama: {
    label: 'Local AI with Ollama',
    model: 'qwen3-coder-next:q4_K_M',
    modelSizeGb: 51,
    minMemoryGb: 64,
    download: 'https://ollama.com/download',
    library: 'https://ollama.com/search?c=tools',
    url: 'http://localhost:11434',
  },
  openrouter: {
    label: 'Cloud AI with OpenRouter',
    model: 'anthropic/claude-haiku-5.5',
    modelName: 'Claude Haiku 5.5',
    inputPerMillionUsd: 0.10,
    outputPerMillionUsd: 0.50,
    keysUrl: 'https://openrouter.ai/keys',
    modelsUrl: 'https://openrouter.ai/models?supported_parameters=tools',
    apiBase: 'https://openrouter.ai/api/v1',
    pricesChecked: '30 November 2026',
  },
}

// Cost model for lab 4 with cloud AI. The instructor's estimate was "about
// $1.42 for four weeks of Splunk labs"; these are the assumptions that produce
// it. An investigation question makes several tool calls, and each call sends
// the conversation so far again, so input tokens dominate.
export const COST_MODEL = {
  weeks: 4,
  questionsPerWeek: 25,
  inputTokensPerQuestion: 120000,
  outputTokensPerQuestion: 4400,
}

export function costEstimate(model = COST_MODEL, ai = AI.openrouter) {
  const questions = model.weeks * model.questionsPerWeek
  const inputTokens = questions * model.inputTokensPerQuestion
  const outputTokens = questions * model.outputTokensPerQuestion
  const usd = (inputTokens / 1e6) * ai.inputPerMillionUsd + (outputTokens / 1e6) * ai.outputPerMillionUsd
  return { questions, inputTokens, outputTokens, usd: Math.round(usd * 100) / 100 }
}

// Where the Kit itself is published. The wizard passes its own address to the
// builder, so a site embeds the labs from the same Kit that made it.
export const KIT = {
  defaultUrl: 'https://cyber-hax-kit.vercel.app/',
  labs: { linux: 'labs/linux/', soc: 'labs/soc/', cyberchef: 'labs/cyberchef/', dockerZip: 'labs/soc-docker/local-ai-cyberlab.zip', linuxSources: 'labs/linux/SOURCES.md', settings: 'labs/settings/', runner: 'labs/runner/', progress: 'labs/progress/', handshakePcap: 'labs/programs/tcp-handshake-wireshark/tcp-handshake.pcap' },
}

// Lab 1. Copied from ai-polylab browser-linux-ai-lab (labs/linux/app).
export const TERMINAL = {
  name: 'Browser Linux AI Lab',
  repoWeb: 'https://github.com/djfusco/ai-polylab',
}

export const TOOLS = {
  cyberchef: { name: 'CyberChef', url: 'https://gchq.github.io/CyberChef/', license: 'Apache-2.0' },
  dockerDesktop: { name: 'Docker Desktop', url: 'https://www.docker.com/products/docker-desktop/' },
  homebrew: { name: 'Homebrew', url: 'https://brew.sh/' },
}

// What the setup steps need on the Mac. Source: scripts/preflight.sh
export const CLI_TOOLS = ['docker', 'python3', 'openssl', 'curl', 'jq', 'git', 'make']

// HAX bits used by the generator. Source: `hax site --theme polaris-flex-theme`
// (hax 26.8.1) and https://browser.hax.cloud.
export const HAX = {
  cloud: 'https://browser.hax.cloud',
  local: 'http://127.0.0.1:8080/haxcms-browser/',
  buildVersion: '26.8.1',
  theme: {
    element: 'polaris-flex-theme',
    path: '@haxtheweb/polaris-theme/lib/polaris-flex-theme.js',
    name: 'Polaris Flex',
  },
}
