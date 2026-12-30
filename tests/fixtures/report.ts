import { detect, groupFaults, policy } from '../../src/shared/fault-policy.js'
import { rank } from '../../src/shared/projection.js'
import type { StrataReport, Snapshot, Fault } from '../../src/shared/schema.js'

function report(year: number, months: number, totals: number[]): StrataReport {
  const snapshots: Snapshot[] = []
  const faults: Fault[] = []
  const years = new Set<number>()
  for (const [i, totalLines] of totals.entries()) {
    const date = new Date(Date.UTC(year, i * months, 1))
    const current = date.getUTCFullYear()
    const prev = snapshots.at(-1)
    const cohortLines: Snapshot['cohortLines'] = {}
    let remaining = totalLines
    // 样例中旧年份代码只减少，余量由当前年份补足。
    if (prev) {
      const retention = Math.min(0.985, totalLines / Math.max(prev.totalLines, 1) * 0.96)
      for (const [key, count] of Object.entries(prev.cohortLines)) {
        if (+key === current) continue
        const kept = Math.floor(count * retention)
        cohortLines[+key] = kept
        remaining -= kept
      }
    }
    if (remaining) {
      cohortLines[current] = remaining
      years.add(current)
    }
    const sha = (0x98c2000 + i * 919).toString(16).padEnd(40, '0')
    snapshots.push({ sha, effectiveTime: date.getTime() / 1000, timestamp: date.getTime() / 1000, totalLines, cohortLines,
      fileCount: Math.ceil(totalLines / 97), drilldown: {} })
    const fault = prev && detect(prev, snapshots[i], i-1)
    if (fault) faults.push({ ...fault, ...rank(new Map()), commits: [sha] })
  }
  const last = snapshots.at(-1)
  return {
    schemaVersion: 2,
    analysis: { slices: 36, exclude: [], ignoreRevs: { requested: false, count: 0 }, policy },
    paths: [], states: [], events: [], intervals: [], attribution: [], noise: [], excluded: [],
    faultGroups: groupFaults(faults, snapshots), repository: { name: 'atlas-core', branch: 'main', headSha: last?.sha ?? null, shallow: false },
    summary: { commitCount: snapshots.length > 1 ? 1842 : snapshots.length, fileCount: last?.fileCount ?? 0,
      totalLines: last?.totalLines ?? 0, dateRange: last ? [snapshots[0].timestamp, last.timestamp] : [] },
    snapshots, faults, cohorts: [...years], commits: [], hotspots: [], warnings: []
  }
}

export const normal = report(2018, 3, [
  20780, 23640, 25130, 24300, 27710, 32200, 34110, 32780,
  37200, 40120, 55800, 59600, 61710, 59820, 66200, 69670,
  74210, 71400, 68200, 47910, 52100, 58340, 65210, 68200,
  75490, 79510, 78200, 85310, 91340, 94720, 92200, 98642
])
export const single = report(2024, 1, [33])
export const empty = report(2024, 1, [])
export const zero = report(2024, 1, [0, 0])
export const longSpan = report(1970, 24, Array.from({ length: 36 }, (_, i) => 1200 + i * 901))
