import type { StrataReport } from '../../shared/schema.js'
import { groupFaults } from '../../shared/fault-policy.js'
import { activity, type createProjection } from '../../shared/projection.js'
export type Range = [number, number]

export function windowReport(report: StrataReport, [start, end]: Range) {
  if (start === 0 && end === report.snapshots.length - 1) return report
  const snapshots = report.snapshots.slice(start, end + 1)
  const last = snapshots.at(-1)!
  const summary = { ...report.summary, fileCount: last.fileCount, totalLines: last.totalLines }
  // 保留原始区间编号，供归因与抽屉定位提交。
  const faults = report.faults.filter(f => f.interval >= start && f.interval < end).map(f => ({ ...f }))
  const cohorts = report.cohorts.filter(year => snapshots.some(s => s.cohortLines[year]))
  return { ...report, summary, snapshots, cohorts, faults, faultGroups: groupFaults(faults, report.snapshots, report.analysis.policy) }
}

export function selection(report: StrataReport, range: Range, patterns: string[], index: ReturnType<typeof createProjection>) {
  const view = windowReport(report, range)
  const { commitCount, changes } = activity(report, range, patterns)
  const { directories, languages } = index.totals(range)
  const top = (counts: Map<string, number>) => [...counts].sort((a,b) =>
    b[1]-a[1] || (a[0] < b[0] ? -1 : 1)).slice(0,5)
  const topLanguages = top(new Map([...languages].filter(([key]) => key && !key.startsWith('.'))))
  const remaining = [...languages].reduce((sum, [key,n]) => sum + (topLanguages.some(([name]) => name === key) ? 0 : n), 0)
  if (remaining) topLanguages.push(['', remaining])
  return { ...view, summary: { ...view.summary, commitCount },
    topDirectories: top(directories), topLanguages, topChanges: top(changes) }
}

export type SelectionReport = ReturnType<typeof selection>

export function day(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(0, 10)
}

export function history({ snapshots, summary }: StrataReport) {
  if (!snapshots.length) return '—'
  const times = snapshots.length === 1 && summary.dateRange.length === 2
    ? summary.dateRange : [snapshots[0].effectiveTime, snapshots.at(-1)!.effectiveTime]
  return times.map(day).join(' → ') + ' UTC'
}

export function month(seconds: number) {
  return new Date(seconds * 1000).toISOString().slice(0, 7)
}

export function command(report: StrataReport, patterns: string[]) {
  const args = ['--branch=' + report.repository.branch, '--slices=' + report.analysis.slices,
    ...(report.analysis.ignoreRevs.requested ? ['--respect-ignore-revs'] : []),
    ...report.analysis.include.map(p => '--include=' + p),
    ...[...report.analysis.exclude, ...patterns].map(p => '--exclude=' + p)]
  return { args, text: 'git-strata ' + args.map(a => "'" + a.replace(/'/g, "'\\''") + "'").join(' ') }
}
