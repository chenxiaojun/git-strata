import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cacheDirectory } from '../../src/core/cache.js'
import { fixtureGit } from '../../src/core/git/runner.js'

export interface Revision {
  files: Record<string, string | null>
  branch?: string
  year?: number
  time?: number
  from?: number
  merge?: number
  subject?: string
}

const data = (text: string) => `data ${Buffer.byteLength(text)}\n${text}\n`

function build(revisions: Revision[]) {
  let stream = ''
  for (const [i, rev] of revisions.entries()) {
    const time = rev.time ?? 1609459200 + i * 86400
    const author = rev.year ? Date.UTC(rev.year, 5) / 1000 : time
    stream += `commit refs/heads/${rev.branch ?? 'main'}\nmark :${i + 1}\n`
    stream += `author A <a@example.test> ${author} +0000\ncommitter B <b@example.test> ${time} +0000\n`
    stream += data(rev.subject ?? `revision ${i + 1}`)
    if (rev.from) stream += `from :${rev.from}\n`
    if (rev.merge) stream += `merge :${rev.merge}\n`
    for (const [path, text] of Object.entries(rev.files)) {
      const name = JSON.stringify(path)
      stream += text === null ? `D ${name}\n` : `M 100644 inline ${name}\n` + data(text)
    }
    stream += '\n'
  }
  return stream + 'done\n'
}

export async function withRepo<T>(revisions: Revision[], fn: (path: string) => Promise<T>) {
  const path = await mkdtemp(join(tmpdir(), 'git-strata-test-'))
  try {
    await fixtureGit(path, ['init', '-q', '-b', 'main'])
    if (revisions.length) await fixtureGit(path, ['fast-import', '--quiet'], build(revisions))
    return await fn(path)
  } finally {
    await Promise.all([path, cacheDirectory(path)].map(dir => rm(dir, { recursive: true, force: true })))
  }
}

export function options(path: string, slices = 36) {
  return { path, branch: 'HEAD', slices, cache: false }
}

export function benchmarkHistory() {
  const files: Record<string, string> = {}
  for (let i = 0; i < 1000; i++) files[`src/file-${i}.ts`] = `// file ${i}\n\n`
  const revisions: Revision[] = [{ files }]
  for (let i = 1; i < 1001; i++) {
    const n = Math.floor(i / 5) % 100
    revisions.push({ files: { [`src/file-${n}.ts`]: `// file ${n}\n\nexport const x = ${i}\n` } })
  }
  return revisions
}

// 4 个主线提交，UTC 起点固定；刷新间隔 11 天，最后完整删除缓存。
export function noiseHistory(): Revision[] {
  const cache = '.helm/repo/cache/'
  const files = {
    [cache+'primary.yaml']: 'a\n'.repeat(73000),
    [cache+'one/copy.yaml']: 'b\n'.repeat(16000),
    [cache+'two/copy.yaml']: 'b\n'.repeat(16000),
    [cache+'control.yaml']: 'c\n'.repeat(16000)
  }
  const start = Date.UTC(2020,0,1)/1000
  return [
    { time: start, files: { 'src/main.ts': 'code\n'.repeat(100) } },
    { time: start+86400, files },
    { time: start+12*86400, files: Object.fromEntries(Object.entries(files).map(([p,v]) => [p, v.replaceAll('a','d').replaceAll('b','e').replaceAll('c','f')])) },
    { time: start+23*86400, files: Object.fromEntries(Object.keys(files).map(p => [p,null])) }
  ]
}
