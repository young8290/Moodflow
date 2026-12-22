// HTTPS WebDAV fixture for the isolated runner. The released client uses normal Windows trust.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:https'
import path from 'node:path'
import { createHash } from 'node:crypto'

export async function withWebDav(fixture, test) {
  const username = 'moodflow-ci'
  const password = 'synthetic webdav login fixture'
  const authorization = `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`
  const passphrase = process.env.MF_ACCEPTANCE_TLS_PFX_PASSWORD
  assert(passphrase, 'Missing the temporary fixture certificate password')
  const pfx = await readFile(path.join(fixture, 'webdav-local.pfx'))
  const files = new Map()
  const collections = new Set(['/dav/'])
  const policy = { weakManifestTag: false, rejectReplacement: false, staleWrites: 0 }
  const prefix = '/dav/MoodflowSync-v1/'
  const etag = (bytes) => `"${createHash('sha256').update(bytes).digest('hex')}"`

  const server = createServer({ pfx, passphrase }, async (request, response) => {
    const send = (status, bytes) => { response.writeHead(status); response.end(bytes) }
    try {
      if (request.headers.authorization !== authorization) return send(401)
      const key = request.url?.startsWith(prefix) && request.url.slice(prefix.length)
      if (key === false || key === undefined) return send(404)
      if (request.method === 'MKCOL' && ['', 'objects/'].includes(key)) {
        if (collections.has(request.url)) return send(405)
        if (key === 'objects/' && !collections.has(prefix)) return send(409)
        collections.add(request.url)
        return send(201)
      }
      if (!/^(?:config\.mfsync|index\.mfsync|objects\/[a-f0-9]{64}\.mfsync)$/.test(key)) return send(404)
      const previous = files.get(key)
      if (request.method === 'GET') {
        if (!previous) return send(404)
        const tag = etag(previous)
        response.setHeader('ETag', key === 'index.mfsync' && policy.weakManifestTag ? `W/${tag}` : tag)
        return send(200, previous)
      }
      if (request.method !== 'PUT') return send(405)
      const chunks = []
      let size = 0
      for await (const chunk of request) {
        size += chunk.length
        if (size > 1024 * 1024) return send(413)
        chunks.push(chunk)
      }
      const current = files.get(key)
      const allowed = current
        ? request.headers['if-match'] === etag(current)
        : request.headers['if-none-match'] === '*'
      const rejectedReplacement = key === 'index.mfsync' && current && policy.rejectReplacement
      if (!allowed || rejectedReplacement) {
        policy.staleWrites++
        return send(412)
      }
      const bytes = Buffer.concat(chunks)
      files.set(key, bytes)
      response.setHeader('ETag', etag(bytes))
      return send(current ? 204 : 201)
    } catch {
      if (!response.headersSent) send(500)
      else response.destroy()
    }
  })
  try {
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = `https://127.0.0.1:${server.address().port}/dav/`
    await test({ url, username, password, files, policy })
  } finally {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
}
