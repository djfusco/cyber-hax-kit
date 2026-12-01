// Serve the wizard locally: node scripts/serve.mjs [port]   (default 5173)
// Static files only, on 127.0.0.1. No Cross-Origin-Opener-Policy header, which
// would cut the link between the wizard tab and the HAX tab it opens.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.argv[2]) || 5173
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.zip': 'application/zip', '.md': 'text/markdown; charset=utf-8' }
const allowed = ['index.html', 'wizard/', 'src/', 'vendor/', 'labs/']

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
    if (!file.startsWith(root + path.sep) || !allowed.some((a) => rel === a || rel.startsWith(a))) {
      res.writeHead(404).end('not found')
      return
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404).end('not found')
        return
      }
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
      res.end(data)
    })
  })
  .listen(port, '127.0.0.1', () => console.log(`Cyber Kit Generator: http://127.0.0.1:${port}/`))
