// The SOC console's evidence, in two shapes. Pure functions: app.js calls
// them with its state, and the tests call them directly.
//
// - legacyEvidence: what window.cyberKitEvidence() returns, read same-origin
//   by the lab runner (labs/runner). Old sites use it, so it stays as it was.
// - protocolEvidence: the same work as hax-lab `evidence` (commands, queries,
//   notes; plain text). The console has no shell, so commands is empty;
//   queries are the learner's own searches; notes hold the AI-analyst chat, then
//   the audit log (the chat comes first, so a cap cuts the audit log).

/** The goals the console can report on: those of every catalog lab that uses it. */
export function socGoals(catalog) {
  const out = []
  const seen = new Set()
  for (const lab of catalog || []) {
    if (lab.tool !== 'soc') continue
    for (const g of (lab.kind === 'mission' ? lab.milestones : lab.goals) || []) {
      if (seen.has(g.id)) continue
      seen.add(g.id)
      out.push({ id: g.id, label: g.title })
    }
  }
  return out
}

export function legacyEvidence({ scenario, searches = [], audit = [], history = [] }) {
  return {
    tool: 'soc',
    scenario,
    searches: searches.slice(-100),
    audit: audit.slice(-300).map((a) => ({ ts: a.ts, event: a.event, tool: a.tool, executed_query: a.executed_query, query: a.query, error_code: a.error_code })),
    chat: history.filter((m) => m.role === 'user' || (m.role === 'assistant' && m.content)).slice(-40).map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) })),
  }
}

const text = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v))

export function protocolEvidence(legacy) {
  const e = legacy && typeof legacy === 'object' ? legacy : {}
  const list = (v) => (Array.isArray(v) ? v : [])
  const queries = list(e.searches).map((s) => text(s && s.query)).filter(Boolean)
  const audit = list(e.audit).map((a) => [a.event, a.tool, a.executed_query || a.query, a.error_code].map(text).filter(Boolean).join(' ')).filter(Boolean)
  const chat = list(e.chat).map((m) => `${text(m.role)}: ${text(m.content)}`)
  const notes = [
    e.scenario ? `Scenario: ${text(e.scenario)}` : '',
    chat.length ? `AI analyst chat:\n${chat.join('\n')}` : '',
    audit.length ? `Audit log:\n${audit.join('\n')}` : '',
  ].filter(Boolean).join('\n\n')
  return { commands: [], queries, notes }
}
