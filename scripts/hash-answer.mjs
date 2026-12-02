// Hash an answer for lab.yaml:  node scripts/hash-answer.mjs <lab-id> "<answer>" ["<answer>" ...]
// Prints one sha256 per answer. Keep the plain answers out of the repository.
import { answerHash, normalizeAnswer } from '../labs/shared/hash.js'

const [labId, ...answers] = process.argv.slice(2)
if (!labId || !answers.length) {
  console.error('usage: node scripts/hash-answer.mjs <lab-id> "<answer>" ["<answer>" ...]')
  process.exit(1)
}
for (const a of answers) console.log(`${await answerHash(labId, a)}  # normalized length ${normalizeAnswer(a).length}`)
