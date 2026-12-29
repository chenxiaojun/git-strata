import type { Attribution, Counts, PathState, Ranking, Snapshot, StrataReport } from './schema.js'
import { detect, groupFaults } from './fault-policy.js'
import { exclusions } from './exclusions.js'
import { noiseAt, type LargeFile } from './noise.js'

export function rank(files: Map<string, number>): Ranking {
  const dirs = new Map<string, number>()
  for (const [path, value] of files) {
    if (!value) continue
    let slash = path.indexOf('/')
    if (slash < 0) dirs.set('.', (dirs.get('.') ?? 0) + value)
    while (slash >= 0) {
      const dir = path.slice(0, slash)
      dirs.set(dir, (dirs.get(dir) ?? 0) + value)
      slash = path.indexOf('/', slash + 1)
    }
  }
  function top(values: Map<string, number>) {
    const entries: Ranking['files'] = []
    let total = 0
    for (const [path, lines] of values) {
      if (!lines) continue
      total++
      const index = entries.findIndex(e => Math.abs(lines) > Math.abs(e.lines) ||
        (Math.abs(lines) === Math.abs(e.lines) && path < e.path))
      if (index >= 0) entries.splice(index, 0, { path, lines })
      else if (entries.length < 10) entries.push({ path, lines })
      if (entries.length > 10) entries.pop()
    }
    return { entries, total }
  }
  const f = top(files), d = top(dirs)
  return { files: f.entries, directories: d.entries, fileTotal: f.total, directoryTotal: d.total }
}

function total(state?: PathState) {
  return Object.values(state?.lines ?? {}).reduce((a,b) => a+b, 0)
}

function snapshot(report: StrataReport, index: number, active: Map<number, PathState>) {
  const { sha, timestamp, effectiveTime } = report.snapshots[index]
  const byYear = new Map<number, { files: Map<string, number>; origins: Set<string> }>()
  const cohortLines: Counts = {}
  const large: LargeFile[] = []
  let totalLines = 0
  for (const [id, state] of active) {
    const path = report.paths[id]
    if (state.large) large.push({ id, path, lines: total(state), ...state.large })
    for (const [year, count] of Object.entries(state.lines)) {
      if (!byYear.has(+year)) byYear.set(+year, { files: new Map(), origins: new Set() })
      byYear.get(+year)!.files.set(path, count)
      cohortLines[+year] = (cohortLines[+year] ?? 0) + count
      totalLines += count
    }
    for (const origin of state.origins) {
      const commit = report.commits[origin]
      byYear.get(commit.authorYear)!.origins.add(commit.sha)
    }
  }
  const drilldown: Snapshot['drilldown'] = {}
  for (const [year, group] of byYear)
    drilldown[year] = { ...rank(group.files), commits: [...group.origins].sort() }
  return { large, value: { sha, timestamp, effectiveTime, totalLines, fileCount: active.size, cohortLines, drilldown } }
}

// 以原始报告为唯一输入。排除集合可以含目录和子文件，命中的路径只处理一次。
export function project(report: StrataReport, patterns: string[] = []): StrataReport {
  const exclude = exclusions(patterns)
  const changes = report.snapshots.map(() => new Map<number, number | null>())
  report.events.forEach((events, id) => {
    if (!exclude(report.paths[id])) for (const [slice, state] of events) changes[slice].set(id, state)
  })
  const active = new Map<number, PathState>()
  const snapshots: Snapshot[] = []
  const faults: StrataReport['faults'] = []
  const noise: StrataReport['noise'] = []
  const policy = report.analysis.policy
  for (const [i, events] of changes.entries()) {
    const deltas = new Map<string, number>()
    for (const [id, key] of events) {
      const state = key === null ? undefined : report.states[key]
      deltas.set(report.paths[id], total(state) - total(active.get(id)))
      if (state) active.set(id, state)
      else active.delete(id)
    }
    const { value, large } = snapshot(report, i, active)
    snapshots.push(value)
    noise.push(...noiseAt(i, large))
    if (!i) continue
    const fault = detect(snapshots[i-1], value, i-1, policy)
    if (fault?.kind === 'bulk_import')
      noise.push({ reason: 'bulk_import', slice: i, lines: fault.delta, paths: [] })
    if (fault) faults.push({ ...fault, ...rank(deltas), commits: report.intervals[i-1].map(id => report.commits[id].sha) })
  }
  noise.push(...report.noise.filter(n => n.excluded))
  const last = snapshots.at(-1)
  const cohorts = [...new Set(snapshots.flatMap(s => Object.keys(s.cohortLines).map(Number)))].sort((a,b) => a-b)
  const summary = { ...report.summary, totalLines: last?.totalLines ?? 0, fileCount: last?.fileCount ?? 0 }
  const attribution = report.attribution.map((a): Attribution => {
    if (a.scope === 'cache' || !patterns.length) return a
    if (a.scope === 'paths' && !a.pathIds.some(id => exclude(report.paths[id]))) return a
    return { ...a, status: 'invalidated', top: [], trigger: undefined, otherParents: undefined }
  })
  return { ...report, snapshots, cohorts, faults, faultGroups: groupFaults(faults, snapshots, policy),
    hotspots: report.hotspots.filter(h => !exclude(h.path)), summary, noise, attribution }
}
