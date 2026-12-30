// Development only. No proxy, directory listings, generated pages or credentials.
import { createServer } from 'node:http'
import { readdirSync, readFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { port } from './config.mjs'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const types = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.js':'text/javascript; charset=utf-8', '.webmanifest':'application/manifest+json',
  '.webp':'image/webp', '.png':'image/png', '.woff':'font/woff', '.txt':'text/plain; charset=utf-8'
}
const assets = new Map()
function collect(dir, prefix) {
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    if (file.name.startsWith('.') || file.isSymbolicLink()) continue
    const path = join(dir, file.name)
    const key = prefix + file.name
    if (file.isDirectory()) collect(path, key + '/')
    if (file.isFile() && Object.hasOwn(types, extname(path))) assets.set(key, path)
  }
}
collect(root, '/')
for (const [alias, key] of [['/', '/index.html'], ['/ouvrir', '/ouvrir.html'], ['/ouvrir/', '/ouvrir.html']])
  assets.set(alias, assets.get(key))

const host = '127.0.0.1'
const server = createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  if (req.headers.host !== `${host}:${port}`) return res.writeHead(400).end()
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return res.writeHead(405, { Allow:'GET, HEAD' }).end()
  const path = assets.get(req.url.split('?')[0])
  if (!path) return res.writeHead(404).end()
  try {
    const data = readFileSync(path)
    res.writeHead(200, { 'Content-Type':types[extname(path)], 'Content-Length':data.length })
    res.end(req.method === 'HEAD' ? undefined : data)
  } catch {
    res.writeHead(404).end()
  }
})
server.listen(port, host, () => {
  console.log(`Kiwi Wallet   http://${host}:${port}/`)
  console.log('The wallet uses public test networks. Approved actions publish to those networks.')
})
