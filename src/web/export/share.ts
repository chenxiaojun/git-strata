import { exclusions } from '../../shared/exclusions'
import { injectReport, type Preferences } from '../../shared/html'
import { activity, project } from '../../shared/projection'
import type { StrataReport } from '../../shared/schema'

export type ShareOptions = NonNullable<StrataReport['redactions']>

// 只在下载时压缩字典。区间本身不能证明提交触及了保留路径。
function trimReport(source: StrataReport, patterns: string[]) {
  const exclude = exclusions(patterns)
  const pathIds = new Map<number, number>(), stateIds = new Map<number, number>()
  const used = new Set<number>()
  const paths = source.paths.filter((path, id) => {
    if (exclude(path)) return false
    pathIds.set(id, pathIds.size)
    return true
  })
  const events = [...pathIds.keys()].map(id => source.events[id].map(([slice, state]): [number, number | null] => {
    if (state === null) return [slice, null]
    if (!stateIds.has(state)) {
      stateIds.set(state, stateIds.size)
      for (const origin of source.states[state].origins) used.add(origin)
    }
    return [slice, stateIds.get(state)!]
  }))
  const keep = <T extends { path: string; commits: number[] }>(entries: T[]) =>
    entries.filter(entry => {
      if (exclude(entry.path)) return false
      for (const id of entry.commits) used.add(id)
      return true
    })
  const touches = keep(source.touches ?? [])
  const modifications = keep(source.modifications ?? [])
  const hotspots = keep(source.hotspots)
  const ids = new Map<number, number>()
  const commits = source.commits.filter((_, id) => {
    if (!used.has(id)) return false
    ids.set(id, ids.size)
    return true
  })
  const remap = (id: number) => ids.get(id)!
  const reindex = <T extends { commits: number[] }>(entry: T) => ({ ...entry, commits: entry.commits.map(remap) })
  const states = [...stateIds.keys()].map(id => {
    const state = source.states[id]
    return { ...state, origins: state.origins.map(remap) }
  })
  const intervals = source.intervals.map(list => list.filter(id => used.has(id)).map(remap))
  const attribution = source.attribution.map(a => {
    const mapped = a.pathIds.filter(id => pathIds.has(id)).map(id => pathIds.get(id)!)
    if (a.scope === 'window' || mapped.length !== a.pathIds.length)
      return { ...a, pathIds: mapped, status: 'invalidated' as const, top: [], trigger: undefined, otherParents: undefined }
    return { ...a, pathIds: mapped }
  })
  const include = source.analysis.include.filter(scope => {
    const prefix = scope.endsWith('/') ? scope : scope + '/'
    return paths.some(path => path === scope || path.startsWith(prefix))
  })
  return project({ ...source, paths, events, states, commits, intervals, attribution,
    analysis: { ...source.analysis, include, exclude: [] },
    summary: { ...source.summary, commitCount: activity(source, [0, source.snapshots.length - 1], patterns).commitCount },
    touches: source.touches && touches.map(reindex), modifications: source.modifications && modifications.map(reindex), hotspots: hotspots.map(reindex) })
}

export function shareHtml(shell: string, source: StrataReport, preferences: Preferences, options: ShareOptions) {
  const patterns = [...source.analysis.exclude, ...(preferences.exclusions ?? [])]
  const trim = options.trim && patterns.length > 0
  const report = trim ? trimReport(source, patterns) : { ...source }
  if (options.hideRemote) {
    report.repository = { ...report.repository }
    delete report.repository.remoteUrl
  }
  // 同一提交可能同时触及公开文件和排除路径，标题中也可能直接出现路径或域名。
  if (options.hideTitles) report.commits = report.commits.map(c => ({ ...c, subject: '' }))
  else if (trim || options.hideRemote) {
    const hidden = new Set<string>()
    if (trim) {
      const exclude = exclusions(patterns)
      for (const path of source.paths) if (exclude(path)) hidden.add(path)
      for (const entry of source.touches ?? []) if (exclude(entry.path)) hidden.add(entry.path)
      for (const pattern of patterns) {
        const literal = pattern.replace(/\/\*\*$/, '')
        if (!/[*?]/.test(literal)) hidden.add(literal)
      }
    }
    if (options.hideRemote && source.repository.remoteUrl)
      hidden.add(new URL(source.repository.remoteUrl).hostname)
    const terms = [...hidden].map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const matches: RegExp[] = []
    for (let i = 0; i < terms.length; i += 256)
      matches.push(new RegExp(terms.slice(i,i+256).join('|'), 'i'))
    report.commits = report.commits.map(c => matches.some(re => re.test(c.subject)) ? { ...c, subject: '' } : c)
  }
  const hideTitles = options.hideTitles && source.commits.some(c => c.subject)
  const hideRemote = options.hideRemote && !!source.repository.remoteUrl
  if (trim || hideTitles || hideRemote) {
    report.sanitized = true
    report.redactions = {
      trim: trim || !!source.redactions?.trim,
      hideTitles: hideTitles || !!source.redactions?.hideTitles,
      hideRemote: hideRemote || !!source.redactions?.hideRemote
    }
  }
  return injectReport(shell, report, trim ? { ...preferences, exclusions: [] } : preferences)
}
