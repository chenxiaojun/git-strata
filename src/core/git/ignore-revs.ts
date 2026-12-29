import { randomUUID } from 'node:crypto'
import { open, unlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GitError, type Git } from './runner.js'

// 只查询本仓配置。不要让 Git 从当前工作区打开该文件。
export async function ignoreRevs(git: Git, sha: string) {
  let config: string
  try {
    config = await git.text('config', '--local', '--no-includes', '--null', '--get-all', 'blame.ignoreRevsFile')
  } catch (error) {
    git.signal?.throwIfAborted()
    if (error instanceof GitError && error.code === 1) return []
    throw new Error('无法读取本仓忽略修订配置')
  }
  const paths = config.split('\0').slice(0, -1)
  const ids = new Set<string>()
  let remaining = 1024 * 1024
  try {
    for (const path of new Set(paths.slice(paths.lastIndexOf('') + 1))) {
      if (/^[a-z]:|\\|(^|\/)(\.git|\.env[^/]*|local\.properties|[^/]*(?:\.jks|\.keystore|keystore\.properties))($|\/)/i.test(path)
        || path.split('/').some(s => !s || s === '.' || s === '..')) throw new Error()
      const entry = await git.text('ls-tree', '-zl', sha, '--', path)
      const object = /^100\d+ blob ([a-f0-9]+)\s+(\d+)\t/.exec(entry)
      if (!object || (remaining -= +object[2]) < 0) throw new Error()
      const content = await git.text('cat-file', 'blob', object[1])
      for (const row of content.split('\n')) {
        const id = row.split('#')[0].trim().toLowerCase()
        if (!id) continue
        if (id.length !== sha.length || !/^[a-f0-9]+$/.test(id)) throw new Error()
        ids.add(id)
        if (ids.size > 10000) throw new Error()
      }
    }
    const result = [...ids].sort()
    if (result.length) {
      const types: string[] = []
      for await (const line of git.records(['cat-file', '--batch-check=%(objecttype)'], '\n', result.join('\n') + '\n'))
        types.push(line)
      if (types.length !== result.length || types.some(t => t !== 'commit')) throw new Error()
    }
    return result
  } catch {
    git.signal?.throwIfAborted()
    throw new Error('忽略修订列表无效，请检查目标提交中的普通文件、完整提交 ID 和大小限制')
  }
}

// 所有 blame 使用同一集合，大列表避免超过平台 argv 长度限制。
export async function withIgnoreArgs<T>(ids: string[], fn: (args: string[]) => Promise<T>) {
  if (ids.length <= 128) return fn(ids.flatMap(id => ['--ignore-rev', id]))
  const file = join(tmpdir(), 'git-strata-ignore-' + randomUUID())
  const handle = await open(file, 'wx', 0o600).catch(() => { throw new Error('无法创建临时忽略修订列表') })
  try {
    try {
      await handle.writeFile(ids.join('\n') + '\n')
    } catch {
      throw new Error('无法写入临时忽略修订列表')
    } finally { await handle.close() }
    return await fn(['--ignore-revs-file', file])
  } finally {
    await unlink(file).catch(() => { throw new Error('无法清理临时忽略修订列表') })
  }
}
