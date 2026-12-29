import type { ExcludedCount, StrataReport } from '../shared/schema.js'
import { noiseAt, type LargeFile } from '../shared/noise.js'
import { countExcluded, type BlobInfo } from './git/tree.js'
import type { Git } from './git/runner.js'
import type { category } from './git/filters.js'

function empty(): ExcludedCount {
  return { files: 0, lines: 0, binary: 0, unknown: 0 }
}

type Entry = { blob: string; kind: 'cache' | 'custom' }
export type Target = { interval: number; paths: string[]; delta: number; cache: boolean }

// 旧规则只统计路径。新增排除项只保留采样点的对象引用，正文预算优先用于末片。
export class Excluded {
  private baseline = new Set<string>()
  private current = new Map<string, Entry>()
  private samples: Map<string, Entry>[] = []

  set(path: string, kind: ReturnType<typeof category>, blob = '') {
    if (kind === 'baseline') this.baseline.add(path)
    else this.baseline.delete(path)
    if (kind === 'cache' || kind === 'custom') this.current.set(path, { kind, blob })
    else this.current.delete(path)
  }

  sample(report: StrataReport) {
    this.samples.push(new Map(this.current))
    report.excluded.push({ baseline: this.baseline.size, cache: empty(), custom: empty() })
  }

  async finish(git: Git, known: Map<string, BlobInfo>, report: StrataReport, targets: Target[]) {
    const ids = new Set<string>()
    for (let i = this.samples.length - 1; i >= 0; i--)
      for (const entry of this.samples[i].values()) ids.add(entry.blob)
    const timeout = await countExcluded(git, ids, known)
    const threshold = report.analysis.policy.bulkLines
    for (const [slice, files] of this.samples.entries()) {
      const totals = report.excluded[slice]
      const previous = this.samples[slice-1]
      const large: LargeFile[] = []
      const content = new Map<string, number>()
      const changes: { path: string; delta: number }[] = []
      for (const [path, { blob, kind }] of files) {
        const count = totals[kind]
        count.files++
        const info = known.get(blob)
        if (info?.binary) { count.binary++; continue }
        if (info?.lines === undefined) { count.unknown++; continue }
        count.lines += info.lines
        if (kind !== 'cache') continue
        if (info.lines >= 10000) {
          if (!content.has(blob)) content.set(blob, content.size)
          large.push({ path, id: -1, content: content.get(blob)!, bytes: info.bytes, lines: info.lines })
        }
        if (!previous) continue
        const old = previous.get(path)
        const prior = old && known.get(old.blob)
        const before = !old || prior?.binary ? 0 : prior?.lines
        if (before !== undefined && info.lines > before) changes.push({ path, delta: info.lines - before })
      }
      report.noise.push(...noiseAt(slice, large, true))
      if (!previous || !changes.length) continue
      const prev = report.excluded[slice-1].cache
      const delta = totals.cache.unknown || prev.unknown ? 0 : totals.cache.lines - prev.lines
      changes.sort((a,b) => b.delta - a.delta)
      const growth = Math.max(delta, changes[0].delta)
      if (growth >= threshold) {
        report.noise.push({ slice, lines: growth, reason: 'cache_growth', paths: [], excluded: true })
        targets.push({ interval: slice-1, paths: changes.map(c => c.path), delta: growth, cache: true })
      }
    }
    if (report.excluded.some(s => s.cache.unknown || s.custom.unknown))
      report.warnings.push('排除项统计达到预算，行数仅为已观测下界')
    return timeout
  }
}
