// Serve the Kit locally: node scripts/serve.mjs [port] [dir]   (default 5173, dist)
// Build dist/ first with `npm run build:pages` (npm start does both).
// Static files only, on 127.0.0.1. No Cross-Origin-Opener-Policy header, which
// would cut the link between the wizard tab and the HAX tab it opens.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.argv[2]) || 5173
const root = path.resolve(repo, process.argv[3] || 'dist')
if (!root.startsWith(repo)) throw new Error('serve only folders inside the repo')
/** A lab's data file is a download, never a page; the sandbox CSP is a second guard if a browser shows it anyway. */
const FILE_HEADERS = Object.freeze({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'Content-Security-Policy': "default-src 'none'; sandbox" })
const types = { '.wasm': 'application/wasm', '.gz': 'application/gzip', '.bin': 'application/octet-stream', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.zip': 'application/zip', '.md': 'text/markdown; charset=utf-8', '.pcap': 'application/vnd.tcpdump.pcap' }

http
  .createServer((req, res) => {
    let rel
    try {
      rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname).replace(/^\/+/, '') || 'index.html'
      if (rel.endsWith('/')) rel += 'index.html'
    } catch {
      res.writeHead(400).end('bad request')
      return
    }
    const file = path.resolve(root, rel)
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(404).end('not found')
      return
    }
    // every header decision uses the resolved path, so labs//files/x or
    // labs/./files/x is the same file, with the same headers
    const at = path.relative(root, file).split(path.sep).join('/')
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404).end('not found')
        return
      }
      const headers = { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
      // HAX serves site pages with COEP credentialless, so an embedded lab
      // page must opt in to being embedded across origins (see docs/hosting.md).
      // a lab's data file is a download, never a page (docs/add-your-lab.md, "A data file")
      // a companion's public exercise file: YAML, UTF-8, never compressed (docs/result-file.md)
      if (/^labs\/programs\/[a-z0-9-]+\/cyberalfred\.yaml$/.test(at)) headers['Content-Type'] = 'application/yaml; charset=utf-8'
      if (at.startsWith('labs/files/')) Object.assign(headers, FILE_HEADERS)
      if (at.startsWith('labs/')) Object.assign(headers, { 'Cross-Origin-Embedder-Policy': 'credentialless', 'Cross-Origin-Resource-Policy': 'cross-origin' })
      // the supplier files are public and read across origins (the lab spec, kit-schema)
      if (['.well-known/lab-supplier.json', '.well-known/hax-lab.json', '.well-known/kit-supplier.json'].includes(at)) headers['Access-Control-Allow-Origin'] = '*'
      res.writeHead(200, headers)
      res.end(data)
    })
  })
  .listen(port, '127.0.0.1', () => console.log(`Cyber Kit Generator: http://127.0.0.1:${port}/`))
