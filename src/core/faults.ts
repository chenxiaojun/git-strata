import type { Fault, Hotspot, Snapshot } from '../shared/schema.js'
import { rank } from './aggregate.js'
import type { Change } from './git/history.js'

export function fault(prev: Snapshot, curr: Snapshot, changes: Map<string, number>, commits: string[]): Fault | undefined {
  const before = prev.totalLines, after = curr.totalLines
  const delta = after - before
  const threshold = 0.25
  if (!before || Math.abs(delta) <= before * threshold) return
  return {
    from: prev.sha, to: curr.sha, before, after, delta,
    rate: Math.abs(delta) / before, threshold, commits, ...rank(changes)
  }
}

export function hotspots(paths: Map<string, string[]>): Hotspot[] {
  const percentile = 0.05, minimum = 5
  const ranked = [...paths].sort(([, a], [, b]) => b.length - a.length)
  if (!ranked.length) return []
  const cutoff = ranked[Math.ceil(ranked.length * percentile) - 1][1].length
  return ranked.filter(([, ids]) => ids.length >= Math.max(cutoff, minimum))
    .map(([path, commits]) => ({ path, commits, count: commits.length, minimum, cutoff, percentile }))
}

// 保留历史中已删除文件的修改记录，纯重命名只迁移记录。
export function track(paths: Map<string, string[]>, change: Change, sha: string) {
  const { path, oldPath, status } = change
  const ids = paths.get(oldPath ?? path) ?? []
  if (oldPath) paths.delete(oldPath)
  if (status === 'M' || (status === 'R' && change.similarity !== 100)) ids.push(sha)
  paths.set(path, ids)
}
