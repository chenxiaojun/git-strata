import type { StrataReport } from '../../shared/schema.js'
import { groupFaults } from '../../shared/fault-policy.js'
export type Window = 'all' | '3' | '1'
export function cutoff(seconds: number, years: number) {
  const d = new Date(seconds * 1000)
  const month = d.getUTCMonth(), day = d.getUTCDate()
  d.setUTCDate(1); d.setUTCFullYear(d.getUTCFullYear() - years)
  d.setUTCMonth(month + 1, 0); d.setUTCDate(Math.min(day, d.getUTCDate()))
  return d.getTime() / 1000
}
export function windowReport(report: StrataReport, window: Window) {
  if (window === 'all' || !report.snapshots.length) return report
  const boundary = cutoff(report.snapshots.at(-1)!.effectiveTime, +window)
  const snapshots = report.snapshots.filter(s => s.effectiveTime >= boundary)
  const ids = new Set(snapshots.map(s => s.sha))
  const faults = report.faults.filter(f => ids.has(f.from) && ids.has(f.to)).map(f => ({ ...f }))
  return { ...report, snapshots, faults, faultGroups: groupFaults(faults, report.snapshots, report.analysis.policy) }
}
export function command(report: StrataReport, patterns: string[]) {
  const args = ['--branch=' + report.repository.branch, '--slices=' + report.analysis.slices,
    ...(report.analysis.ignoreRevs.requested ? ['--respect-ignore-revs'] : []),
    ...[...report.analysis.exclude, ...patterns].map(p => '--exclude=' + p)]
  return { args, text: 'git-strata ' + args.map(a => "'" + a.replace(/'/g, "'\\''") + "'").join(' ') }
}
