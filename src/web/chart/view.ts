import type { StrataReport } from '../../shared/schema.js'
import { groupFaults } from '../../shared/fault-policy.js'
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
