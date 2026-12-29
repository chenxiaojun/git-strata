import type { Counts } from '../../shared/schema.js'
import { diffFlags, year } from './history.js'
import type { Git } from './runner.js'

export interface FileState {
  total: number
  lines: Counts
  origins: Map<string, number>
}

export async function blame(git: Git, sha: string, path: string, ignore: string[] = []): Promise<FileState> {
  const lines: Counts = {}
  const origins = new Map<string, number>()
  let total = 0, id = '', length = 0
  for await (const line of git.records(['blame', ...ignore, ...diffFlags, '--incremental', sha, '--', path], '\n')) {
    if (!id) {
      const fields = line.split(' ')
      id = fields[0]
      length = +fields[3]
    } else if (line.startsWith('author-time ')) {
      origins.set(id, year(+line.slice(12)))
    } else if (line.startsWith('filename ')) {
      const cohort = origins.get(id)
      if (cohort === undefined || !Number.isFinite(cohort) || !(length > 0))
        throw new Error(`无效 blame 行块：${path}`)
      lines[cohort] = (lines[cohort] ?? 0) + length
      total += length
      id = ''
    }
  }
  if (id) throw new Error(`blame 输出不完整：${path}`)
  return { total, lines, origins }
}
