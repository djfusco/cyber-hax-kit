// One-time conversion: each catalog lab.yaml becomes <cyber-lab> HTML in
// catalog/<skills|missions>/<id>/exercise.html (src/convert-lab.js).
// Authoring is HAX-only after this (Dave, 2026-12-08): edit exercise.html
// in HAX, not lab.yaml. lab.yaml stays only because the old runner
// (labs/runner/, the iframe-loader pages of older sites) still reads it.
//
//   node scripts/convert-catalog.mjs                 write the HTML
//   node scripts/convert-catalog.mjs --check         exit 1 if the committed HTML differs
//   node scripts/convert-catalog.mjs --lab-origin https://labs.example.edu
//                                                    (or LAB_ORIGIN=...) where the tools are;
//                                                    default https://cyber-hax-kit.vercel.app
//   node scripts/convert-catalog.mjs --root <dir>    the repository to convert (default: this one)
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import yaml from 'js-yaml'
import { DEFAULT_LAB_ORIGIN, labToExercise } from '../src/convert-lab.js'
import { libraryProblems, readLabYaml } from '../labs/shared/catalog-validate.js'

const args = process.argv.slice(2)
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : '')
// --root <dir>: another copy of the repository (for tests)
const root = path.resolve(opt('--root') || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'))
const labOrigin = new URL(opt('--lab-origin') || process.env.LAB_ORIGIN || DEFAULT_LAB_ORIGIN).origin
const check = args.includes('--check')

let changed = 0
let count = 0
for (const group of ['skills', 'missions']) {
  const dir = path.join(root, 'catalog', group)
  if (!fs.existsSync(dir)) continue
  for (const id of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, id, 'lab.yaml')
    if (!fs.existsSync(file)) continue
    const read = readLabYaml(fs.readFileSync(file, 'utf8'), yaml)
    const problems = read.problem ? [read.problem] : libraryProblems(read.lab)
    if (problems.length) {
      for (const p of problems) console.error(`catalog/${group}/${id}/lab.yaml: ${p}`)
      process.exit(1)
    }
    const lab = read.lab
    const html = labToExercise(lab, { labOrigin })
    const target = path.join(dir, id, 'exercise.html')
    const old = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : null
    count++
    if (old === html) continue
    changed++
    if (check) console.error(`catalog/${group}/${id}/exercise.html differs from its lab.yaml conversion`)
    else fs.writeFileSync(target, html)
  }
}
console.log(`convert-catalog: ${count} labs, ${changed} ${check ? 'differ' : 'written'} (tools on ${labOrigin})`)
if (check && changed) process.exit(1)
