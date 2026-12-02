// The config download for Docker labs: answers in, files out (pure).
//
// Overlays only: it never copies the lab's code. Passwords and keys are
// placeholders; the lab's `make env` generates the real secrets on the
// student's own laptop, and the student pastes their own OpenRouter key.

import { AI, LAB, SERVICES } from './data/facts.js'
import { plan as makePlan } from './kit.js'
import { downloadCommand } from './content/setup.js'
import { kitLinks } from './kit-links.js'

export const PLACEHOLDER = '<generated-by-make-env>'
export const KEY_PLACEHOLDER = '<paste-your-own-key-into-.env-never-here>'

/** The settings this student needs, without any secret value. */
export function aiSettings(answers) {
  const plan = makePlan(answers)
  if (plan.aiFor.docker === 'openrouter') {
    return { AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: KEY_PLACEHOLDER, DEFAULT_MODEL: AI.openrouter.model }
  }
  return { AI_PROVIDER: 'ollama', OPENROUTER_API_KEY: '', DEFAULT_MODEL: AI.ollama.model, MODEL_NUM_CTX: '65536' }
}

/**
 * @returns {null | { files: Record<string, string> }} null when the plan has no Docker lab
 */
export function buildConfig(answers, options = {}) {
  const plan = { ...makePlan(answers), kit: kitLinks(options.kitUrl) }
  if (!plan.docker) return null
  const ai = aiSettings(answers)
  const env = [
    '# Cyber Kit settings for the Local AI Cyberlab.',
    '# This is an EXAMPLE. Do not copy it over .env: run `make env` in the lab',
    '# folder (it generates random passwords), then copy only the AI lines below',
    '# into the .env it made. Never commit or share .env.',
    '',
    '# --- AI provider (your choice in the Cyber Kit) ---',
    `AI_PROVIDER=${ai.AI_PROVIDER}`,
    ai.AI_PROVIDER === 'openrouter' ? '# Paste your own key into .env only (https://openrouter.ai/keys).' : null,
    `OPENROUTER_API_KEY=${ai.OPENROUTER_API_KEY}`,
    `DEFAULT_MODEL=${ai.DEFAULT_MODEL}`,
    ai.MODEL_NUM_CTX ? `MODEL_NUM_CTX=${ai.MODEL_NUM_CTX}` : null,
    '',
    '# --- Made for you by `make env` (random, on your laptop) ---',
    'SPLUNK_START_ARGS=--accept-license',
    'SPLUNK_GENERAL_TERMS=--accept-sgt-current-at-splunk-com',
    `SPLUNK_ADMIN_PASSWORD=${PLACEHOLDER}`,
    `SPLUNK_MCP_USER=${LAB.serviceAccount}`,
    `SPLUNK_MCP_PASSWORD=${PLACEHOLDER}`,
    `SPLUNK_HEC_TOKEN=${PLACEHOLDER}`,
    `MCP_AUTH_TOKEN=${PLACEHOLDER}`,
    `WEBUI_SECRET_KEY=${PLACEHOLDER}`,
    `WEBUI_ADMIN_EMAIL=${LAB.adminEmailDefault}`,
    `WEBUI_ADMIN_PASSWORD=${PLACEHOLDER}`,
  ].filter((l) => l !== null).join('\n') + '\n'

  // Open WebUI model settings, as `make start` creates them (configure_openwebui.py).
  const model = {
    id: LAB.presetModelId,
    name: LAB.presetModelName,
    base_model_id: ai.DEFAULT_MODEL,
    provider: ai.AI_PROVIDER,
    connection: ai.AI_PROVIDER === 'openrouter'
      ? { type: 'openai-compatible', base_url: AI.openrouter.apiBase, model_ids: [ai.DEFAULT_MODEL], key: 'from OPENROUTER_API_KEY in .env' }
      : { type: 'ollama', base_url: 'http://host.docker.internal:11434' },
    params: { function_calling: 'native', temperature: 0.2, ...(ai.MODEL_NUM_CTX ? { num_ctx: Number(ai.MODEL_NUM_CTX) } : {}), system: 'prompts/soc-analyst.md' },
    tools: ['server:mcp:splunk'],
    note: 'For reference only: make start applies these settings for you. Never openrouter/auto.',
  }

  const services = SERVICES.filter((s) => !s.provider || s.provider === ai.AI_PROVIDER)
  const readme = `# Cyber Kit config for ${LAB.name}

Made by the Cyber Kit Generator for **${AI[ai.AI_PROVIDER].label}**.
Nothing in this folder is secret: passwords are placeholders, and your key
never goes here.

Follow the **Set up your lab** pages in your Workbench. In short:

\`\`\`
${downloadCommand(plan.kit)}
make env
\`\`\`

Then copy the AI lines from \`env.example\` into the \`.env\` that \`make env\`
made${ai.AI_PROVIDER === 'openrouter' ? ', and paste your own OpenRouter key there (only there)' : ''}, and run:

\`\`\`
make preflight
make setup
make ingest
make status
make smoke
\`\`\`

You want \`6/6 checks passed\`.

Files:

- \`env.example\`: the AI settings for your choice, and what \`make env\` fills in.
- \`openwebui-model.json\`: the Open WebUI model settings \`make start\` creates.

Every service listens on 127.0.0.1 (this computer only):

${services.map((s) => `- ${s.name}: ${s.url}`).join('\n')}
`
  return {
    files: {
      'cyberlab-config/env.example': env,
      'cyberlab-config/openwebui-model.json': `${JSON.stringify(model, null, 2)}\n`,
      'cyberlab-config/README.md': readme,
    },
  }
}
