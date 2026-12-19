// Write the Wireshark lab's capture from its fixed values (labs/programs/
// tcp-handshake-wireshark/pcap.js). No dependencies; the same bytes every time.
//   node scripts/make-handshake-pcap.mjs           write tcp-handshake.pcap
//   node scripts/make-handshake-pcap.mjs --check   exit 1 if the committed file differs
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handshakePcap } from '../labs/programs/tcp-handshake-wireshark/pcap.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const PCAP_PATH = 'labs/programs/tcp-handshake-wireshark/tcp-handshake.pcap'
const file = path.join(root, PCAP_PATH)
const bytes = handshakePcap()
if (process.argv.includes('--check')) {
  const old = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0)
  if (!Buffer.from(bytes).equals(old)) {
    console.error(`${PCAP_PATH} differs from its script: run node scripts/make-handshake-pcap.mjs`)
    process.exit(1)
  }
  console.log(`${PCAP_PATH}: matches its script (${bytes.length} bytes)`)
} else {
  fs.writeFileSync(file, bytes)
  console.log(`wrote ${PCAP_PATH} (${bytes.length} bytes, 3 packets)`)
}
