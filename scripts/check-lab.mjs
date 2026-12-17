// Is a lab ready for a pull request? (docs/add-your-lab.md)
//   npm run check:lab <id>             one lab
//   npm run check:lab <id> -- --online also fetch a web tool's frame headers (one request)
//   npm run check:lab -- --all         every lab in catalog/ (precheck); starter text is a problem
// Flags: --strict (starter text is a problem), --root <dir> (for tests).
// Exit 0: no problems. 1: problems. 2: the command was wrong.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkAll, checkLab, report } from '../tools/lab-tools/check-lab.js'

const args = process.argv.slice(2)
const flags = new Set(['--all', '--online', '--strict', '--help'])
let root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ids = []
for (let i = 0; i < args.length; i++) {
  const a = args[i]
  if (a === '--root') {
    if (!args[i + 1]) {
      console.error('check:lab: --root needs a folder.')
      process.exit(2)
    }
    root = path.resolve(args[++i])
  } else if (a.startsWith('--')) {
    if (!flags.has(a)) {
      console.error(`check:lab: ${a} is not a flag check:lab knows. It takes --all, --online, --strict and --root <dir>.`)
      process.exit(2)
    }
  } else ids.push(a)
}
const has = (f) => args.includes(f)
if (has('--help') || (!ids.length && !has('--all')) || (ids.length && has('--all')) || ids.length > 1) {
  console.log('usage: npm run check:lab <id> [-- --online]   or   npm run check:lab -- --all')
  process.exit(has('--help') ? 0 : 2)
}
const opts = { strict: has('--strict') || has('--all'), online: has('--online') }
const results = has('--all') ? await checkAll(root, opts) : [await checkLab(root, ids[0], opts)]
for (const r of results) console.log(report(r))
const bad = results.filter((r) => r.problems.length)
if (bad.length) {
  console.log(`\n${bad.length === 1 && results.length === 1 ? 'Fix the problems above' : `${bad.length} of ${results.length} labs have problems. Fix them`}, then run the check again. The guide: docs/add-your-lab.md`)
  process.exit(1)
}
if (results.length > 1) console.log(`check:lab: ${results.length} labs, no problems`)
