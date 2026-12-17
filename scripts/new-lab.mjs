// Start a library lab from the template (docs/add-your-lab.md).
//   npm run new:lab                       asks for what it needs
//   npm run new:lab -- --id count-failed-sign-ins --title "Count the failed sign-ins" \
//     --connection page --author "Ada Lovelace" --license-apache
// Flags: --id, --title, --connection page|window|program, --kind skill|mission
// (default skill), --author, --license <SPDX id> or --license-apache (to
// confirm Apache-2.0), --tool-url <https address> (window labs), --root <dir>
// (where the repository is; for tests). Without a terminal, every required
// flag must be given. It never overwrites anything.
import path from 'node:path'
import readline from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { askMissing, createLab, newLabProblems, parseNewLabArgs } from '../tools/lab-tools/new-lab.js'

const HELP = `npm run new:lab -- [flags]

  --id <id>                lower case letters, digits and dashes (the folder name)
  --title "<title>"        the lab's name
  --connection <how>       page, window or program
  --kind <kind>            skill (default) or mission
  --author "<name>"        who wrote it, as they want to be credited
  --license <SPDX id>      such as CC-BY-4.0; or
  --license-apache         to confirm Apache-2.0, the kit's own licence
  --tool-url <address>     window labs: the https address of the web tool
  --root <dir>             the repository (default: this one)

With no flags in a terminal, it asks. The guide: docs/add-your-lab.md`

const { values, problems } = parseNewLabArgs(process.argv.slice(2))
if (values.help) {
  console.log(HELP)
  process.exit(0)
}
if (problems.length) {
  for (const p of problems) console.error(`new:lab: ${p}`)
  process.exit(2)
}

// In a terminal, ask for what is missing. Never a default licence: the author says it.
if (process.stdin.isTTY && process.stdout.isTTY) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  let closed = false
  rl.on('close', () => {
    closed = true
  })
  await askMissing(values, async (q) => {
    if (closed) throw new Error('closed')
    return rl.question(`${q}: `)
  }).catch(() => {
    console.error('\nnew:lab: stopped before the lab was made. Nothing was written.')
    process.exit(2)
  })
  rl.close()
}

const missing = newLabProblems(values)
if (missing.length) {
  for (const p of missing) console.error(`new:lab: ${p}`)
  process.exit(2)
}
const root = path.resolve(values.root || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'))
const made = await createLab(root, values, { yaml })
if (made.problems.length) {
  for (const p of made.problems) console.error(`new:lab: ${p}`)
  process.exit(1)
}
for (const f of made.written) console.log(`wrote ${f}`)
console.log(`
Next:
  1. Replace every "Replace with" line in lab.yaml.
  2. Hash each accepted answer: node scripts/hash-answer.mjs ${values.id} "<answer>"
  3. Write page.html, in HAX or by hand. The kit adds the lab itself.
  4. Make exercise.html again from lab.yaml: node scripts/convert-catalog.mjs
  5. Check it: npm run check:lab ${values.id}
The guide: docs/add-your-lab.md`)
