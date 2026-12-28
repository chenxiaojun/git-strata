import { dirname } from 'node:path/posix'
import type { Commit, Counts, Ranking, Snapshot } from '../shared/schema.js'
import type { FileState } from './git/blame.js'

export function rank(files: Map<string, number>): Ranking {
  const directories = new Map<string, number>()
  for (const [path, value] of files) {
    const dir = dirname(path)
    directories.set(dir, (directories.get(dir) ?? 0) + value)
  }
  const top = (values: Map<string, number>) => [...values]
    .filter(([, lines]) => lines !== 0)
    .sort(([a, x], [b, y]) => Math.abs(y) - Math.abs(x) || a.localeCompare(b))
    .slice(0, 10).map(([path, lines]) => ({ path, lines }))
  return { files: top(files), directories: top(directories) }
}

export class Aggregate {
  files = new Map<string, FileState>()
  private totals: Counts = {}
  private total = 0

  replace(path: string, state?: FileState) {
    const old = this.files.get(path)
    const delta = (state?.total ?? 0) - (old?.total ?? 0)
    this.total += delta
    for (const [key, count] of Object.entries(old?.lines ?? {})) {
      this.totals[+key] -= count
      if (!this.totals[+key]) delete this.totals[+key]
    }
    if (state) {
      for (const [key, count] of Object.entries(state.lines))
        this.totals[+key] = (this.totals[+key] ?? 0) + count
      this.files.set(path, state)
    } else this.files.delete(path)
    return delta
  }

  snapshot(commit: Commit): Snapshot {
    const byYear = new Map<number, { files: Map<string, number>; origins: Set<string> }>()
    for (const year of Object.keys(this.totals))
      byYear.set(+year, { files: new Map(), origins: new Set() })
    for (const [path, state] of this.files) {
      for (const [key, count] of Object.entries(state.lines)) byYear.get(+key)!.files.set(path, count)
      for (const [id, year] of state.origins) byYear.get(year)!.origins.add(id)
    }
    const drilldown: Snapshot['drilldown'] = {}
    for (const [year, group] of byYear)
      drilldown[year] = { ...rank(group.files), commits: [...group.origins].sort() }
    return {
      sha: commit.sha, timestamp: commit.committedAt, fileCount: this.files.size,
      totalLines: this.total, cohortLines: { ...this.totals }, drilldown
    }
  }
}
