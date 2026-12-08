// Catalog fixtures (catalog/*/<id>/fixtures/*.json) are public, so a command
// that would name an answer is stored as { "command_base64": "..." }.
// decodeFixture returns a copy with each one decoded to { "command": "..." },
// for the build and the tests. Node only (Buffer).

export function decodeFixture(data) {
  const out = JSON.parse(JSON.stringify(data || {}))
  const cmds = out.evidence && out.evidence.commands
  if (Array.isArray(cmds)) {
    out.evidence.commands = cmds.map((c) => {
      if (!c || typeof c !== 'object' || typeof c.command_base64 !== 'string') return c
      const { command_base64: b64, ...rest } = c
      return { ...rest, command: Buffer.from(b64, 'base64').toString('utf8') }
    })
  }
  return out
}
