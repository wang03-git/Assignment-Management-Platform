import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import worker, { lostInlineFormatting, blobId, download, logUpdate, splitExport, sync } from './worker.js'

const body = '# 个人管理工作台\n' + '需求内容'.repeat(30) + '\n![][image1]\n[image1]: <data:image/png;base64,YWJj>'
const source = () => new Response(body, { headers: { 'Content-Type': 'text/x-markdown' } })
const readme = '# 工作台\n\n## 更新日志\n\n说明\n\n### 历史记录\n'
const doc = await download(source)
const image = 'docs/' + [...doc.assets.keys()][0]

test('extract and deduplicate inline images, compare UTF-8 using Git blob IDs', async () => {
  const result = await splitExport(body + '\n' + body.replaceAll('image1', 'image2'))
  assert.equal(result.assets.size, 1)
  assert.ok(!result.markdown.includes('data:image/'))
  assert.match(result.markdown, /\[image2\]: requirements-assets\/[0-9a-f]{64}\.png/)
  assert.equal(await blobId(doc.bytes), execFileSync('git', ['hash-object', '--stdin'], {input:doc.bytes}).toString().trim())
  assert.equal(worker.fetch, undefined)
})

test('reject login pages, unrecognized images and missing log instead of replacing files', async () => {
  await assert.rejects(download(() => new Response('<html>sign in</html>')))
  await assert.rejects(splitExport(body.replace('png','svg+xml')))
  assert.throws(() => logUpdate('# hello', 1))
  assert.equal((await sync('', source)).status, 'awaiting_token')
})

function mock(files, fail = '') {
  const writes = []
  async function request(url, options) {
    if (url.startsWith('https://docs.google.com/')) {
      assert.equal(options.headers.Authorization, undefined)
      return source()
    }
    const path = new URL(url).pathname.split('/git/')[1]
    assert.equal(options.headers.Authorization, 'Bearer mock')
    if (options.body) writes.push([path, JSON.parse(options.body)])
    if (path === fail) return new Response(null, {status:409})
    const responses = {
      'ref/heads/main': {object:{sha:'head'}},
      'commits/head': {tree:{sha:'base'}},
      'trees/base': {tree: Object.entries({'README.md':'readme',...files}).map(([path,sha])=>({path,sha,type:'blob'}))},
      'blobs/readme': {encoding:'base64',content:Buffer.from(readme).toString('base64')},
      blobs:{sha:'picture'}, trees:{sha:'updated'}, commits:{sha:'commit'}, 'refs/heads/main':{},
    }
    assert.ok(path in responses)
    return Response.json(responses[path])
  }
  return {writes,request}
}

test('no writes on identical exports, repair a missing asset in a single commit', async () => {
  const files = {'docs/requirements.md':await blobId(doc.bytes)}
  const same = mock({...files,[image]:'picture'})
  assert.equal((await sync('mock',same.request)).status,'unchanged')
  assert.equal(same.writes.length,0)
  const {writes,request} = mock(files)
  assert.equal((await sync('mock',request)).uploaded,1)
  assert.deepEqual(writes.map(([k])=>k),['blobs','trees','commits','refs/heads/main'])
  const tree = writes[1][1].tree
  assert.equal(tree[0].content,doc.markdown)
  assert.match(tree[1].content,/在线需求文档同步[\s\S]*### 历史记录/)
  assert.equal(tree[2].path,image)
  assert.deepEqual(writes[2][1].parents,['head'])
  assert.deepEqual(writes[3][1],{sha:'commit',force:false})
})

test('image failure preserves main, concurrent updates never force-push', async () => {
  const failed = mock({},'blobs')
  await assert.rejects(sync('mock',failed.request),/409/)
  assert.equal(failed.writes.length,1)
  const conflict = mock({[image]:'picture'},'refs/heads/main')
  await assert.rejects(sync('mock',conflict.request),/409/)
  assert.equal(conflict.writes.at(-1)[1].force,false)
})

test('skip Google export formatting loss but keep substantive edits', () => {
  const original = '版本 ' + '\x60user_id\x60 和 \x60#fff\x60 '.repeat(4)
  const plain = '版本 ' + 'user\\_id 和 \\#fff '.repeat(4)
  assert.equal(lostInlineFormatting(original, plain), true)
  assert.equal(lostInlineFormatting(original, plain.replace('fff','000')), false)
  assert.equal(lostInlineFormatting(original, original.replaceAll('user_id','userID')), false)
})

test('merge consecutive sync runs only until local midnight', () => {
  const d = new Date('2027-01-02T15:59:59Z')
  const initial = '\n## 更新日志\n\n### 历史记录\n'
  const merged = logUpdate(logUpdate(logUpdate(initial, 1, d), 0, d), 2, d)
  assert.equal(merged.match(/在线需求文档同步/g).length, 1)
  assert.match(merged, /补充 3 张配图.*累计 3 次，最近 23:59:59/)
  assert.equal(logUpdate(merged, 0, new Date(+d + 1000)).match(/在线需求文档同步/g).length, 2)
  assert.ok(merged.endsWith('\n### 历史记录\n'))
})
