// Production server: serves the built site from dist/ and the /api routes.
// Run with `npm run build && npm start` (Node 24 runs TypeScript directly).
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import { createApiHandler } from './handler.ts'

for (const f of ['.env', '.env.local']) if (existsSync(f)) process.loadEnvFile(f)

const api = createApiHandler(process.env)
const dist = join(import.meta.dirname, '..', 'dist')
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
}

const server = createServer(async (req, res) => {
  if (await api(req, res)) return
  const path = normalize(decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)).replace(/^([/\\])+/, '')
  let file = join(dist, path)
  if (!file.startsWith(dist) || !existsSync(file) || path === '') file = join(dist, 'index.html')
  try {
    res.setHeader('Content-Type', types[extname(file)] ?? 'application/octet-stream')
    res.end(await readFile(file))
  } catch {
    res.statusCode = 404
    res.end('Not found')
  }
})

const port = Number(process.env.PORT) || 3000
server.listen(port, () => console.log(`Comparo in ascolto su http://localhost:${port}`))
