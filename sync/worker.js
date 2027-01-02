// Google Docs -> GitHub real-time sync Worker (modeled after Cooking-Menu/sync/worker.js)
// Configure Cloudflare secret: GITHUB_TOKEN (fine-grained token with Contents: read/write on this repo).

const DOC_ID = '1rAi0tuPhLzBU8Yd8OElfFYb6RcL_dOOdAbljJ2TJD0Q'
const SOURCE = `https://docs.google.com/document/d/${DOC_ID}/export?format=md`
const REPO = 'wang03-git/Assignment-Management-Platform'
const TARGET_PATH = 'docs/requirements.md'
const BRANCH = 'main'
const API_BASE = `https://api.github.com/repos/${REPO}`

export async function splitExport(body) {
  if (body.length > 16_000_000) throw Error('Export too large')
  const assets = new Map()
  const pattern = /^\[image\d+\]: <data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})>/gm
  let markdown = ''
  let offset = 0
  for (const match of body.matchAll(pattern)) {
    const [, type, data] = match
    if (data.length % 4 || data.length > 8_000_000) throw Error('Image limit exceeded')
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data))
    const id = Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
    const relPath = `requirements-assets/${id}.${type}`
    assets.set(relPath, data)
    if (assets.size > 32) throw Error('Too many images')
    markdown += body.slice(offset, match.index) + match[0].slice(0, match[0].indexOf('<')) + relPath
    offset = match.index + match[0].length
  }
  markdown += body.slice(offset)
  if (/data:image\//i.test(markdown)) throw Error('Unsupported inline image')
  return { markdown, assets }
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

// Git compares the complete blob, including the byte length of the UTF-8 text.
export async function blobId(bytes) {
  const header = new TextEncoder().encode('blob ' + bytes.length + '\0')
  const blob = new Uint8Array(header.length + bytes.length)
  blob.set(header)
  blob.set(bytes, header.length)
  const hash = await crypto.subtle.digest('SHA-1', blob)
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('')
}

export function logUpdate(readme, count, date = new Date()) {
  const start = readme.indexOf('\n## 更新日志\n')
  const at = readme.indexOf('\n### ', start)
  if (start < 0 || at < 0) throw Error('Missing README changelog')
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(date)
  const title = '\n### ' + day + ' · 在线需求文档同步\n\n'
  const tail = readme.slice(at)
  const old = tail.startsWith(title) && tail.slice(title.length).match(/^- 已同步 Google Docs 需求正文.*?。可在仓库内直接阅读更新后的需求。.*\n/)
  const previous = old ? old[0] : ''
  const runs = Number(previous.match(/累计 (\d+) 次/)?.[1] || (old ? 1 : 0)) + 1
  const images = count + Number(previous.match(/补充 (\d+) 张/)?.[1] || 0)
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', timeStyle: 'medium' }).format(date)
  const entry = title + '- 已同步 Google Docs 需求正文' +
    (images ? '，补充 ' + images + ' 张配图' : '') + '。可在仓库内直接阅读更新后的需求。累计 ' + runs + ' 次，最近 ' + time + '（UTC+8）。\n'
  return readme.slice(0, at) + entry + tail.slice(old ? title.length + previous.length : 0)
}

// Google sometimes drops every inline code span and escapes the same punctuation.
export function lostInlineFormatting(current, exported) {
  const span = /(?<!\x60)\x60([^\x60\n]+)\x60(?!\x60)/g
  if (exported.match(span) || (current.match(span)?.length || 0) < 5) return false
  const unescape = text => text.replace(/\\([:_#+&*.\-])/g, '$1')
  return unescape(current.replace(span, '$1')) === unescape(exported)
}

export async function sync(token, request = fetch) {
  const { markdown, assets, bytes } = await download(request)
  if (!token) return { status: 'awaiting_token', bytes: bytes.length, images: assets.size }

  async function github(path, body, method = 'POST') {
    const response = await request(API_BASE + path, {
      method: body ? method : 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(20000),
      headers: {
        'User-Agent': 'amp-doc-sync',
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!response.ok) throw Error('GitHub ' + path + ' HTTP ' + response.status)
    return response.json()
  }

  const head = (await github('/git/ref/heads/' + BRANCH)).object.sha
  const base = (await github('/git/commits/' + head)).tree.sha
  const snapshot = await github('/git/trees/' + base + '?recursive=1')
  if (snapshot.truncated) throw Error('Incomplete GitHub tree')
  const files = new Map(snapshot.tree.filter(f => f.type === 'blob').map(f => [f.path, f.sha]))
  const missing = [...assets].filter(([name]) => !files.has('docs/' + name))
  if (!missing.length && files.get(TARGET_PATH) === await blobId(bytes)) return { status: 'unchanged' }

  if (!missing.length && files.has(TARGET_PATH) && !/\x60[^\x60\n]+\x60/.test(markdown)) {
    const old = await github('/git/blobs/' + files.get(TARGET_PATH))
    if (old.encoding !== 'base64') throw Error('Invalid PRD encoding')
    const current = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(old.content), c => c.charCodeAt(0)))
    if (lostInlineFormatting(current, markdown)) return { status: 'unchanged' }
  }

  const readme = await github('/git/blobs/' + files.get('README.md'))
  if (readme.encoding !== 'base64') throw Error('Invalid README encoding')
  const text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(readme.content), c => c.charCodeAt(0)))
  const tree = [
    { path: TARGET_PATH, content: markdown },
    { path: 'README.md', content: logUpdate(text, missing.length) },
  ]
  for (const [name, content] of missing) {
    const { sha } = await github('/git/blobs', { content, encoding: 'base64' })
    tree.push({ path: 'docs/' + name, sha })
  }
  const result = await github('/git/trees', {
    base_tree: base,
    tree: tree.map(file => ({ ...file, type: 'blob', mode: '100644' })),
  })
  const commit = await github('/git/commits', {
    message: 'docs: sync requirements from Google Docs',
    tree: result.sha, parents: [head],
  })
  // A concurrent push must win. The next scheduled run reads the new head.
  await github('/git/refs/heads/' + BRANCH, { sha: commit.sha, force: false }, 'PATCH')
  return { status: 'updated', uploaded: missing.length, commit: commit.sha }
}

export default {
  async scheduled(_event, env) {
    console.log(JSON.stringify(await sync(env.GITHUB_TOKEN)))
  },
}
