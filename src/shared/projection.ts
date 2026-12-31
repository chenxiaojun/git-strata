import { adjust, directoryOf, groupCounts, groupLayers, singleRoot, languageMember, otherLeaders, type GroupDimension } from './dimensions.js'
import type { Attribution, Counts, PathState, Ranking, Snapshot, StrataReport } from './schema.js'
import { detect, groupFaults } from './fault-policy.js'
import { exclusions } from './exclusions.js'
import { noiseAt, type LargeFile } from './noise.js'

function changeDirectories() {
  return { lines: new Map<string, number>(), paths: new Map<string, number>() }
}

function addChange(dirs: ReturnType<typeof changeDirectories>, path: string, delta: number, sign: number) {
  if (!delta) return
  addDirectories(dirs.lines, path, sign * delta)
  addDirectories(dirs.paths, path, sign)
}

// 子目录覆盖父目录全部变动文件才折叠。只比较净行数会误合并增删相抵的分支。
export function rankChanges(files: Map<string, number>, index?: ReturnType<typeof changeDirectories>): Ranking {
  const dirs = index ?? changeDirectories()
  if (!index) for (const [path, delta] of files) addChange(dirs, path, delta, 1)
  const visible = new Map(dirs.lines)
  for (const [dir, count] of dirs.paths) {
    const slash = dir.lastIndexOf('/')
    if (!count || slash < 0) continue
    const parent = dir.slice(0, slash)
    if (dirs.paths.get(parent) === count) visible.delete(parent)
  }
  return ranking(files, visible)
}

export function rank(files: Map<string, number>): Ranking {
  const dirs = new Map<string, number>()
  for (const [path, value] of files) addDirectories(dirs, path, value)
  return ranking(files, dirs)
}

function addDirectories(dirs: Map<string, number>, path: string, value: number) {
  let slash = path.indexOf('/')
  if (slash < 0) dirs.set('.', (dirs.get('.') ?? 0) + value)
  while (slash >= 0) {
    const dir = path.slice(0, slash)
    dirs.set(dir, (dirs.get(dir) ?? 0) + value)
    slash = path.indexOf('/', slash + 1)
  }
}

function ranking(files: Map<string, number>, dirs: Map<string, number>): Ranking {
  function top(values: Map<string, number>) {
    const entries: Ranking['files'] = []
    let total = 0
    values.forEach((lines, path) => {
      if (!lines) return
      total++
      const last = entries[9]
      if (last && (Math.abs(lines) < Math.abs(last.lines) ||
        (Math.abs(lines) === Math.abs(last.lines) && path >= last.path))) return
      const index = entries.findIndex(e => Math.abs(lines) > Math.abs(e.lines) ||
        (Math.abs(lines) === Math.abs(e.lines) && path < e.path))
      if (index >= 0) entries.splice(index, 0, { path, lines })
      else if (entries.length < 10) entries.push({ path, lines })
      if (entries.length > 10) entries.pop()
    })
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
  const byYear = new Map<number, { files: Map<string, number>; origins: Set<number> }>()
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
      byYear.get(commit.authorYear)!.origins.add(origin)
    }
  }
  const drilldown: Snapshot['drilldown'] = {}
  for (const [year, group] of byYear)
    drilldown[year] = { ...rank(group.files), commits: [...group.origins].sort((a,b) => a-b) }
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
  return assemble(report, patterns, exclude, i => {
    const events = changes[i]
    const deltas = new Map<string, number>()
    for (const [id, key] of events) {
      const state = key === null ? undefined : report.states[key]
      deltas.set(report.paths[id], total(state) - total(active.get(id)))
      if (state) active.set(id, state)
      else active.delete(id)
    }
    return { ...snapshot(report, i, active), rankChanges: () => rankChanges(deltas) }
  })
}

type Slice = { value: Snapshot; large: LargeFile[]; rankChanges: () => Ranking }

function assemble(report: StrataReport, patterns: string[], exclude: (path: string) => boolean,
  read: (index: number) => Slice): StrataReport {
  const snapshots: Snapshot[] = []
  const faults: StrataReport['faults'] = []
  const noise: StrataReport['noise'] = []
  const policy = report.analysis.policy
  for (let i = 0; i < report.snapshots.length; i++) {
    const { value, large, rankChanges } = read(i)
    snapshots.push(value)
    noise.push(...noiseAt(i, large.sort((a,b) => a.id-b.id)))
    if (!i) continue
    const fault = detect(snapshots[i-1], value, i-1, policy)
    if (fault?.kind === 'bulk_import')
      noise.push({ reason: 'bulk_import', slice: i, lines: fault.delta, paths: [] })
    if (fault) faults.push({ ...fault, ...rankChanges(), commits: report.intervals[i-1] })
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

type YearGroup = {
  lines: number
  files: Map<string, number>
  directories: Map<string, number>
  origins: Map<number, number>
}

// 每个页面独享一份可变索引。只返回新读数和排名，之前的报告不引用这些 Map。
export function createProjection(report: StrataReport) {
  const slices = report.snapshots.map(() => ({
    groups: groupCounts(), fileCount: 0, totalLines: 0, years: new Map<number, YearGroup>(),
    large: new Map<number, LargeFile>(), deltaDirs: changeDirectories(), deltas: new Map<string, number>()
  }))
  const hidden = new Set<number>()

  function apply(id: number, sign: 1 | -1) {
    const path = report.paths[id], events = report.events[id]
    const root = directoryOf(path), nested = directoryOf(path, true), language = languageMember(path)
    let previous = 0
    for (let k = 0; k < events.length; k++) {
      const [start, key] = events[k]
      const state = key === null ? undefined : report.states[key]
      const lines = total(state)
      if (start && lines !== previous) {
        const { deltas, deltaDirs } = slices[start]
        addChange(deltaDirs, path, lines - previous, sign)
        if (sign > 0) deltas.set(path, lines - previous)
        else deltas.delete(path)
      }
      previous = lines
      if (!state) continue
      const end = events[k+1]?.[0] ?? slices.length
      const counts = Object.entries(state.lines)
      for (let i = start; i < end; i++) {
        const slice = slices[i]
        adjust(slice.groups.directory, root, sign * lines)
        adjust(slice.groups.nested, nested, sign * lines)
        adjust(slice.groups.language, language, sign * lines)
        slice.fileCount += sign
        slice.totalLines += sign * lines
        if (state.large) {
          if (sign > 0) slice.large.set(id, { id, path, lines, ...state.large })
          else slice.large.delete(id)
        }
        for (const [year, count] of counts) {
          let group = slice.years.get(+year)
          if (!group) {
            group = { lines: 0, files: new Map(), directories: new Map(), origins: new Map() }
            slice.years.set(+year, group)
          }
          group.lines += sign * count
          if (sign > 0) group.files.set(path, count)
          else group.files.delete(path)
          addDirectories(group.directories, path, sign * count)
        }
        // 多个文件可能共享一个来源，最后一个引用移除后才从钻探中消失。
        for (const origin of state.origins) {
          const refs = slice.years.get(report.commits[origin].authorYear)!.origins
          const n = (refs.get(origin) ?? 0) + sign
          if (n) refs.set(origin, n)
          else refs.delete(origin)
        }
      }
    }
  }

  report.paths.forEach((_, id) => apply(id, 1))
  function update(patterns: string[]) {
    const exclude = exclusions(patterns)
    report.paths.forEach((path, id) => {
      const skip = exclude(path)
      if (skip === hidden.has(id)) return
      if (skip) hidden.add(id)
      else hidden.delete(id)
      apply(id, skip ? -1 : 1)
    })
    if (!patterns.length) return report
    return assemble(report, patterns, exclude, i => {
      const { fileCount, totalLines, years, large, deltas, deltaDirs } = slices[i]
      const drilldown: Snapshot['drilldown'] = {}, cohortLines: Counts = {}
      for (const [year, group] of years) {
        if (!group.files.size) continue
        cohortLines[year] = group.lines
        drilldown[year] = { ...ranking(group.files, group.directories), commits: [...group.origins.keys()].sort((a,b) => a-b) }
      }
      return { value: { ...report.snapshots[i], fileCount, totalLines, cohortLines, drilldown },
        large: [...large.values()], rankChanges: () => rankChanges(deltas, deltaDirs) }
    })
  }
  function groups(dimension: GroupDimension, [start, end]: [number, number]) {
    return groupLayers(slices.slice(start, end + 1).map(s => s.groups), dimension)
  }
  function totals([start, end]: [number, number]) {
    const window = slices.slice(start, end + 1).map(s => s.groups)
    const last = window.at(-1) ?? groupCounts()
    const languageGroups = groupLayers(window, 'language')
    return { directories: singleRoot(window) ? last.nested : last.directory, languageGroups,
      otherLanguages: otherLeaders(last.language, languageGroups.top) }
  }
  return Object.assign(update, { groups, totals })
}

// 区间为左开右闭，单独纳入起点提交。整段历史还包括单切片采样前的触及。
export function activity(report: StrataReport, [start, end]: [number, number], patterns: string[]) {
  const exclude = exclusions(patterns)
  const full = start === 0 && end === report.snapshots.length - 1
  const ids = full ? undefined : new Set(report.intervals.slice(start, end).flat())
  if (ids) {
    const first = report.commits.findIndex(c => c.sha === report.snapshots[start]?.sha)
    if (first >= 0) ids.add(first)
  }
  const visible = (id: number) => !ids || ids.has(id)
  const touched = new Set<number>()
  for (const row of report.touches ?? []) {
    if (!exclude(row.path)) for (const id of row.commits) if (visible(id)) touched.add(id)
  }
  const changes = new Map<string, number[]>()
  for (const row of report.modifications ?? report.hotspots) {
    if (exclude(row.path)) continue
    const commits = ids ? row.commits.filter(visible) : row.commits
    if (commits.length) changes.set(row.path, commits)
  }
  return { commitCount: report.touches ? touched.size : ids?.size ?? report.summary.commitCount, changes }
}
