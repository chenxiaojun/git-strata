import type { Git } from './runner.js'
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

// Git 的二进制启发式检查前 8000 字节。后续字节流式丢弃，不缓存源码。
export async function classify(git: Git, blobs: Iterable<string>, binary: Map<string, boolean>) {
  const todo = [...new Set(blobs)].filter(id => !binary.has(id))
  if (!todo.length) return
  let header = '', id = '', left = 0, probe = 0
  for await (const data of git.stream(['cat-file', '--batch'], todo.join('\n') + '\n')) {
    let pos = 0
    while (pos < data.length) {
      if (!left) {
        const end = data.indexOf(10, pos)
        if (end < 0) { header += data.toString('ascii', pos); break }
        const [object, type, size] = (header + data.toString('ascii', pos, end)).split(' ')
        if (type !== 'blob') throw new Error(`缺少 Git 对象 ${object}，请检查本地历史是否完整`)
        id = object
        binary.set(id, false)
        left = +size + 1
        probe = Math.min(8000, +size)
        pos = end + 1
        header = ''
      }
      const bytes = Math.min(left, data.length - pos)
      const test = Math.min(bytes, probe)
      if (data.subarray(pos, pos + test).includes(0)) binary.set(id, true)
      probe -= test
      pos += bytes
      left -= bytes
    }
  }
  if (left || header || !binary.has(todo.at(-1)!)) throw new Error('Git 对象流不完整')
}
