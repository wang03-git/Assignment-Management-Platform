// Google Docs -> GitHub real-time sync Worker (modeled after Cooking-Menu/sync/worker.js)
// Configure Cloudflare secret: GITHUB_TOKEN (fine-grained token with Contents: read/write on this repo).

const DOC_ID = '1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q'
const SOURCE = `https://docs.google.com/document/d/${DOC_ID}/export?format=md`
const REPO = 'wang03-git/Assignment-Management-Platform'
const TARGET_PATH = 'docs/requirements.md'
const ASSETS_DIR = 'docs/requirements-assets'
const BRANCH = 'main'
const API_BASE = `https://api.github.com/repos/${REPO}/contents`

export async function splitExport(body) {
  const assets = new Map()
  const pattern = /^\[image\d+\]: <data:image\/(png|jpeg|webp);base64,([^>\r\n]+)>/gm
  let markdown = ''
  let offset = 0
  for (const match of body.matchAll(pattern)) {
    const [, type, data] = match
    if (data.length > 8_000_000) throw Error('Image limit exceeded')
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
    const id = Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
    const relPath = `requirements-assets/${id}.${type}`
    assets.set(relPath, data)
    if (assets.size > 32) throw Error('Too many images')
    markdown += body.slice(offset, match.index) + match[0].slice(0, match[0].indexOf('<')) + relPath
    offset = match.index + match[0].length
  }
  markdown += body.slice(offset)
  if (markdown.includes('data:image/')) throw Error('Unsupported inline image')
  return { markdown, assets }
}

function encodeBase64(bytes) {
  if (bytes.toBase64) return bytes.toBase64()
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  }
  return btoa(binary)
}

export async function download(request = fetch) {
  const r = await request(SOURCE, {
    headers: { 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(30000),
  })
  if (!r.ok) throw Error(`Google export HTTP ${r.status}`)
  const body = await r.text()
  const ct = r.headers.get('content-type') || ''
  if (
    !/^(text\/(markdown|plain|x-markdown)|application\/octet-stream)/i.test(ct) ||
    /^\s*</.test(body) ||
    body.trim().length < 100 ||
    !body.includes('个人管理工作台')
  ) {
    throw Error('Unexpected document content, preserving repository copy')
  }
  const { markdown, assets } = await splitExport(body)
  const bytes = new TextEncoder().encode(markdown)
  if (bytes.length > 3_000_000) throw Error('Document too large')
  return { markdown, assets, bytes }
}

export async function sync(token, request = fetch) {
  if (!token) throw Error('GITHUB_TOKEN is not configured')
  const { markdown, assets, bytes } = await download(request)

  const ghFetch = async (url, options = {}, allowMissing = false) => {
    const r = await request(url, {
      ...options,
      redirect: 'manual',
      signal: AbortSignal.timeout(30000),
      headers: {
        'User-Agent': 'amp-doc-sync',
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    })
    if (allowMissing && r.status === 404) {
      await r.body?.cancel()
      return null
    }
    if (!r.ok) throw Error(`GitHub ${options.method || 'GET'} HTTP ${r.status}`)
    return r.json()
  }

  // Upload missing images first (up to 8 per cron tick to stay lean)
  let uploaded = 0
  for (const [relPath, base64Data] of assets.entries()) {
    const fileName = relPath.split('/').pop()
    const url = `${API_BASE}/${ASSETS_DIR}/${fileName}`
    const existing = await ghFetch(`${url}?ref=${BRANCH}`, {}, true)
    if (existing) continue
    if (uploaded >= 8) {
      return { status: 'deferred_images', uploaded }
    }
    await ghFetch(url, {
      method: 'PUT',
      body: JSON.stringify({
        message: `docs: sync image ${fileName}`,
        content: base64Data,
        branch: BRANCH,
      }),
    })
    uploaded++
  }

  const targetUrl = `${API_BASE}/${TARGET_PATH}`
  const existingDoc = await ghFetch(`${targetUrl}?ref=${BRANCH}`, {}, true)
  const newContentB64 = encodeBase64(bytes)

  if (existingDoc && existingDoc.encoding === 'base64') {
    const cleanOld = (existingDoc.content || '').replace(/\s+/g, '')
    if (cleanOld === newContentB64) {
      return { status: 'unchanged', uploaded }
    }
  }

  await ghFetch(targetUrl, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'docs: sync requirements.md from Google Docs',
      content: newContentB64,
      sha: existingDoc?.sha,
      branch: BRANCH,
    }),
  })
  return { status: 'updated', uploaded, bytes: markdown.length }
}

export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(sync(env.GITHUB_TOKEN))
  },
  async fetch(_request, env) {
    try {
      const result = await sync(env.GITHUB_TOKEN)
      return Response.json(result)
    } catch (err) {
      return Response.json({ error: String(err?.message || err) }, { status: 500 })
    }
  },
}
