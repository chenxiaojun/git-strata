import { adjust, directoryOf, languageOf } from '../../shared/dimensions'
import { exclusions } from '../../shared/exclusions'
import type { StrataReport } from '../../shared/schema'
import { diagnose } from '../chart/diagnosis'
import { groupLabel } from '../chart/groups'
import { windowReport, type Range } from '../chart/view'
import type { Labels } from '../i18n/en'

function code(value: string) {
  const fence = '`'.repeat(1 + Math.max(0, ...Array.from(value.matchAll(/`+/g), m => m[0].length)))
  const clean = value.replace(/[\r\n]+/g, ' ')
  return fence + (/^`|`$/.test(clean) ? ' ' + clean + ' ' : clean) + fence
}

// 输入是完整时间轴上的排除投影。仅复制时读取末片和主线区间。
export function markdownSummary(report: StrataReport, patterns: string[], range: Range, t: Labels) {
  const { repository, analysis, snapshots, summary } = windowReport(report, range)
  const { early, jump, age } = diagnose(snapshots)
  const [start, end] = range
  const excluded = exclusions(patterns)
  const iso = (seconds: number) => new Date(seconds * 1000).toISOString().slice(0,10)
  const date = (i: number) => iso(snapshots[i].effectiveTime)
  const span = (a: number, b: number) => date(a) + ' → ' + date(b)
  const history = report.snapshots.length === 1 && summary.dateRange.length === 2
    ? summary.dateRange.map(iso).join(' → ') + ' UTC'
    : snapshots.length ? span(0,snapshots.length-1) + ' UTC' : '—'
  const percent = (n: number) => (100 * n).toFixed(1) + '%'
  const number = (n: number) => n.toLocaleString(t.locale)
  const directories = new Map<string, number>(), languages = new Map<string, number>()
  report.events.forEach((events, id) => {
    const path = report.paths[id]
    if (excluded(path)) return
    const state = events.findLast(([i]) => i <= end)?.[1]
    if (state == null) return
    const count = Object.values(report.states[state].lines).reduce((a,b) => a+b, 0)
    adjust(directories, directoryOf(path), count)
    adjust(languages, languageOf(path), count)
  })
  const top = (counts: Map<string, number>) => [...counts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,5)
  const shares = (entries: [string, number][]) => entries
    .map(([key,n]) => code(groupLabel(key,t)) + ' ' + percent(n / summary.totalLines)).join(' · ') || t.none
  const topLanguages = top(new Map([...languages].filter(([key]) => key && !key.startsWith('.'))))
  const remaining = [...languages].reduce((sum, [key,n]) => sum + (topLanguages.some(([name]) => name === key) ? 0 : n), 0)
  if (remaining) topLanguages.push(['', remaining])

  const full = start === 0 && end === report.snapshots.length-1
  const windowIds = new Set(report.intervals.slice(start,end).flat())
  const first = report.commits.findIndex(c => c.sha === snapshots[0]?.sha)
  if (first >= 0) windowIds.add(first)
  const visible = (id: number) => full || windowIds.has(id)
  let count = full ? summary.commitCount : windowIds.size
  if (report.touches && (patterns.length || !full || analysis.include.length || analysis.exclude.length)) {
    const touched = new Set<number>()
    for (const row of report.touches) if (!excluded(row.path))
      for (const id of row.commits) if (visible(id)) touched.add(id)
    count = touched.size
  }
  const changes = new Map<string, number>()
  for (const row of report.modifications ?? report.hotspots) {
    if (excluded(row.path)) continue
    const n = row.commits.filter(visible).length
    if (n) changes.set(row.path, n)
  }
  const files = top(changes).map(([path,n],i) => (i+1) + '. ' + code(path) + ' · ' + t.changes + ' ' + number(n))
  const rules = [...analysis.exclude, ...patterns]
  return [
    '## ' + t.health + ' · ' + code(repository.name),
    '', '- ' + t.branch + ' ' + code(repository.branch),
    '- ' + t.range + ' ' + history,
    ...(analysis.include.length ? ['- ' + t.scope + ' ' + analysis.include.map(code).join(', ')] : []),
    ...(rules.length ? ['- ' + t.excluded + ' ' + rules.map(code).join(', ')] : []),
    '- ' + t.commits + ' ' + number(count) + ' · ' + t.files + ' ' + number(summary.fileCount) + ' · ' + t.lines + ' ' + number(summary.totalLines),
    '', '### ' + t.insights, '',
    '- ' + t.earlyYears + ' ' + (early === null ? '—' : percent(early)),
    '- ' + t.largestJump + ' ' + (jump ? (jump.delta > 0 ? '+' : '') + number(jump.delta) + ' ' + t.lineUnit + ' (' + span(jump.index,jump.index+1) + ')' : '—'),
    '- ' + t.medianAge + ' ' + (age === null ? '—' : number(age) + ' ' + t.ageUnit),
    '- ' + t.topDirectories + ' · ' + shares(top(directories)),
    '- ' + t.topLanguages + ' · ' + shares(topLanguages),
    '', '### ' + t.hotspots + ' · Top 5', '', ...(files.length ? files : [t.none])
  ].join('\n')
}
