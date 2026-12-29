import type { Budget, Git } from './runner.js'
import { included } from './filters.js'

export async function tree(git: Git, sha: string) {
  const files = new Map<string, string>()
  for await (const entry of git.records(['ls-tree', '-rz', '--full-tree', sha])) {
    const tab = entry.indexOf('\t')
    const [mode, , blob] = entry.slice(0, tab).split(' ')
    const path = entry.slice(tab + 1)
    if (included(path, mode)) files.set(path, blob)
  }
  return files
}

export interface BlobInfo { binary: boolean; bytes: number; lines?: number }

// 正文按声明长度读取，分隔 LF 不计入文件。仅为尚无 blame 结果的排除项计行。
export async function classify(git: Git, blobs: Iterable<string>, known: Map<string, BlobInfo>, budget?: Budget) {
  const todo = [...new Set(blobs)].filter(id => !known.has(id) ||
    (budget && !known.get(id)!.binary && known.get(id)!.lines === undefined))
  if (!todo.length) return
  let header = '', id = '', left = 0, pos = 0, lines = 0, last = 0, count = 0
  let info: BlobInfo | undefined
  for await (const data of git.stream(['cat-file', '--batch'], todo.join('\n') + '\n', budget)) {
    pos = 0
    while (pos < data.length) {
      if (!info) {
        const end = data.indexOf(10, pos)
        if (end < 0) { header += data.toString('ascii', pos); break }
        const [object, type, size] = (header + data.toString('ascii', pos, end)).split(' ')
        if (type !== 'blob' || todo[count] !== object) throw new Error('缺少 Git 对象，请检查本地历史是否完整')
        id = object
        left = +size
        info = { binary: false, bytes: left }
        lines = last = 0
        pos = end + 1
        header = ''
      }
      const bytes = Math.min(left, data.length - pos)
      const test = Math.min(bytes, Math.max(0, 8000 - (info.bytes - left)))
      if (test && data.subarray(pos, pos + test).includes(0)) info.binary = true
      if (budget && !info.binary && bytes) {
        const part = data.subarray(pos, pos + bytes)
        for (let i = part.indexOf(10); i >= 0; i = part.indexOf(10, i + 1)) lines++
        last = part[bytes - 1]
      }
      left -= bytes
      pos += bytes
      if (!left && pos < data.length) {
        if (data[pos++] !== 10) throw new Error('Git 对象边界无效')
        if (budget && !info.binary) info.lines = lines + Number(info.bytes > 0 && last !== 10)
        known.set(id, info)
        info = undefined
        count++
      }
    }
  }
  if (info || header || count !== todo.length) throw new Error('Git 对象流不完整')
}

export async function countExcluded(git: Git, ids: Set<string>, known: Map<string, BlobInfo>,
  maxBytes = 256 * 1024 ** 2, timeoutMs = 5000) {
  const todo = [...ids].filter(id => !known.get(id)?.binary && known.get(id)?.lines === undefined)
  if (!todo.length) return false
  const budget = { signal: AbortSignal.timeout(timeoutMs), bytes: Infinity }
  try {
    for (let start = 0; start < todo.length && maxBytes > 0; start += 1024) {
      const batch = todo.slice(start, start + 1024)
      const selected: string[] = []
      for await (const line of git.records(['cat-file', '--batch-check'], '\n', batch.join('\n') + '\n', budget)) {
        const [id, type, size] = line.split(' ')
        if (type !== 'blob') throw new Error('缺少排除项 Git 对象')
        if (+size > maxBytes) continue
        maxBytes -= +size
        selected.push(id)
      }
      await classify(git, selected, known, budget)
    }
    return false
  } catch (error) {
    git.signal?.throwIfAborted()
    if (!budget.signal.aborted) throw error
    return true
  }
}
