import type { Commit, Counts } from '../../shared/schema.js'
import { diffFlags, year } from './history.js'
import type { Git } from './runner.js'

export interface FileState {
  total: number
  lines: Counts
  origins: Map<string, number>
}

interface Block { sha: string; orig: number; final: number; length: number; filename: string; boundary: boolean; year: number }

// Git 的 C 风格路径转义包含八进制 UTF-8 字节，不能用 JSON.parse 解码。
function filename(value: string) {
  if (!value.startsWith('"')) return value
  const bytes: number[] = []
  const escapes: Record<string, number> = { a: 7, b: 8, t: 9, n: 10, v: 11, f: 12, r: 13, '"': 34, '\\': 92 }
  for (let i = 1; i < value.length - 1; i++) {
    if (value[i] !== '\\') bytes.push(value.charCodeAt(i))
    else if (/[0-7]/.test(value[i+1])) { bytes.push(parseInt(value.slice(i+1, i+4), 8)); i += 3 }
    else bytes.push(escapes[value[++i]])
  }
  return Buffer.from(bytes).toString('utf8')
}

async function blocks(git: Git, revision: string, path: string, ignore: string[], ranges: string[], emit: (block: Block) => void) {
  const years = new Map<string, number>(), boundaries = new Set<string>()
  let sha = '', orig = 0, final = 0, length = 0
  await git.lines(['blame', ...ignore, ...diffFlags, '--incremental', ...ranges, revision, '--', path], line => {
    if (!sha) {
      const fields = line.split(' ')
      sha = fields[0]; orig = +fields[1] - 1; final = +fields[2] - 1; length = +fields[3]
    } else if (line.startsWith('author-time ')) years.set(sha, year(+line.slice(12)))
    else if (line === 'boundary') boundaries.add(sha)
    else if (line.startsWith('filename ')) {
      const cohort = years.get(sha)
      if (cohort === undefined || !Number.isFinite(cohort) || !(length > 0) || orig < 0 || final < 0)
        throw new Error(`无效 blame 行块：${path}`)
      emit({ sha, orig, final, length, filename: filename(line.slice(9)), boundary: boundaries.has(sha), year: cohort })
      sha = ''
    }
  })
  if (sha) throw new Error(`blame 输出不完整：${path}`)
}

export async function blame(git: Git, sha: string, path: string, ignore: string[] = []): Promise<FileState> {
  const lines: Counts = {}, origins = new Map<string, number>()
  let total = 0
  await blocks(git, sha, path, ignore, [], block => {
    lines[block.year] = (lines[block.year] ?? 0) + block.length
    origins.set(block.sha, (origins.get(block.sha) ?? 0) + block.length)
    total += block.length
  })
  return { total, lines, origins }
}

export interface BlameMetrics {
  rangeCalls: number
  boundaryLines: number
  inheritedLines: number
  fallbackLines: number
  fallbackCalls: number
  fullFallbacks: number
}

// 每行只存 4 字节来源索引，年份由共享提交表给出；零值专用于未填充行。
export class BlameEngine {
  readonly stats: BlameMetrics = { rangeCalls: 0, boundaryLines: 0, inheritedLines: 0, fallbackLines: 0, fallbackCalls: 0, fullFallbacks: 0 }
  private readonly ids: Map<string, number>
  constructor(private git: Git, private commits: Commit[]) {
    this.ids = new Map(commits.map((c, i) => [c.sha, i + 1]))
  }

  async scan(sha: string, path: string, ignore: string[], prev?: string, previous = new Map<string, Uint32Array>()) {
    let rows = new Uint32Array(0), total = 0
    const missing: { start: number; end: number }[] = []
    const put = (block: Block, inherit: boolean) => {
      const end = block.final + block.length
      if (end > rows.length) {
        const next = new Uint32Array(Math.max(end, rows.length * 2))
        next.set(rows); rows = next
      }
      total = Math.max(total, end)
      if (inherit && block.boundary) {
        this.stats.boundaryLines += block.length
        const source = previous.get(block.filename)
        if (block.sha === prev && source && block.orig + block.length <= source.length) {
          rows.set(source.subarray(block.orig, block.orig + block.length), block.final)
          this.stats.inheritedLines += block.length
          return
        }
        missing.push({ start: block.final, end })
        this.stats.fallbackLines += block.length
        return
      }
      const id = this.ids.get(block.sha)
      if (id === undefined) throw new Error('blame 来源不在可达历史中')
      rows.fill(id, block.final, end)
    }
    if (prev) this.stats.rangeCalls++
    await blocks(this.git, prev ? prev + '..' + sha : sha, path, ignore, [], b => put(b, !!prev))
    if (missing.length) {
      this.stats.fallbackCalls++
      const count = missing.reduce((sum, r) => sum + r.end - r.start, 0)
      if (count > total / 2) {
        this.stats.fullFallbacks++
        await blocks(this.git, sha, path, ignore, [], b => put(b, false))
      } else {
        missing.sort((a, b) => a.start - b.start)
        const ranges: typeof missing = []
        for (const range of missing) {
          const last = ranges.at(-1)
          if (last && last.end === range.start) last.end = range.end
          else ranges.push({ ...range })
        }
        await blocks(this.git, sha, path, ignore, ranges.flatMap(r => ['-L', `${r.start+1},${r.end}`]), b => put(b, false))
      }
    }
    rows = rows.slice(0, total)
    const counts = new Map<number, number>()
    for (const id of rows) counts.set(id, (counts.get(id) ?? 0) + 1)
    const lines: Counts = {}, origins = new Map<string, number>()
    for (const [id, count] of counts) {
      if (!id) throw new Error(`blame 行表不完整：${path}`)
      const commit = this.commits[id-1]
      lines[commit.authorYear] = (lines[commit.authorYear] ?? 0) + count
      origins.set(commit.sha, count)
    }
    return { rows, file: { total, lines, origins } }
  }
}
