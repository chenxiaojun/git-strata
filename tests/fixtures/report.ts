import { detect, groupFaults, policy } from '../../src/shared/fault-policy.js'
import { project, rank } from '../../src/shared/projection.js'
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
    if (fault) faults.push({ ...fault, ...rank(new Map()), commits: [] })
  }
  const last = snapshots.at(-1)
  return {
    schemaVersion: 3,
    analysis: { slices: 36, include: [], exclude: [], ignoreRevs: { requested: false, count: 0 }, policy },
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

// 确定性 10,000 路径 × 36 片，所有片均有更新；无真实仓库数据。
export function performanceReport() {
  const commits = Array.from({ length: 36 }, (_,i) => ({ sha: i.toString(16).padStart(40,'0'), authorYear: 2020, authoredAt: 1577836800+i*86400*10, committedAt: 1577836800+i*86400*30, subject: 'synthetic '+i, merge: false }))
  return project({ ...normal, repository: { name: 'synthetic-10k', branch: 'main', headSha: commits[35].sha, shallow: false },
    commits, snapshots: commits.map(c => ({ sha: c.sha, timestamp: c.committedAt, effectiveTime: c.committedAt, totalLines: 0, fileCount: 0, cohortLines: {}, drilldown: {} })),
    paths: Array.from({ length: 10000 }, (_,i) => `src/group-${Math.floor(i/100)}/file-${i}.ts`),
    states: Array.from({ length: 36 }, (_,i) => ({ lines: { 2020: 10+i }, origins: [i] })),
    events: Array.from({ length: 10000 }, () => commits.map((_,i) => [i,i] as [number,number])),
    intervals: commits.slice(1).map((_,i) => [i+1]), attribution: [], noise: [], excluded: [], hotspots: [],
    summary: { commitCount: 36, fileCount: 10000, totalLines: 0, dateRange: [commits[0].committedAt, commits[35].committedAt] }
  })
}
