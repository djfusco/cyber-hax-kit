// Hash an answer for lab.yaml:  node scripts/hash-answer.mjs <lab-id> "<answer>" ["<answer>" ...]
// Several answers in one run are alternatives for ONE goal (any of them is
// right): it prints each answer with its hash, then the answer_sha256 list to
// paste under that goal. Run it once per goal. The terminal shows the plain
// answers; keep them out of the repository.
import { answerHash, normalizeAnswer } from '../labs/shared/hash.js'

const [labId, ...answers] = process.argv.slice(2)
if (!labId || !answers.length) {
  console.error('usage: node scripts/hash-answer.mjs <lab-id> "<answer>" ["<answer>" ...]\nSeveral answers are alternatives for one goal. Run it once per goal.')
  process.exit(1)
}
const hashes = []
for (const a of answers) {
  const h = await answerHash(labId, a)
  hashes.push(h)
  console.log(`${JSON.stringify(a)} (checked as ${JSON.stringify(normalizeAnswer(a))}) -> ${h}`)
}
console.log(`\nFor one goal in ${labId}/lab.yaml (${answers.length === 1 ? 'one answer' : `any of these ${answers.length} answers is right`}):`)
console.log(`    answer_sha256: [${[...new Set(hashes)].join(', ')}]`)
