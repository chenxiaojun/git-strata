import { exclusions } from '../../shared/exclusions'
import { day, history, lastChange, type SelectionReport } from '../chart/view'
import { recentText } from '../chart/diagnosis'
import { groupLabel } from '../chart/groups'
import type { Labels } from '../i18n/en'

function code(value: string) {
  const fence = '`'.repeat(1 + Math.max(0, ...Array.from(value.matchAll(/`+/g), m => m[0].length)))
  const clean = value.replace(/[\r\n]+/g, ' ')
  return fence + (/^`|`$/.test(clean) ? ' ' + clean + ' ' : clean) + fence
}

export function rankings(report: SelectionReport, t: Labels, format = (s: string) => s) {
  const shares = (entries: [string, number][]) => entries.map(([key,n]) =>
    format(groupLabel(key,t)) + ' ' + (report.summary.totalLines ? 100 * n / report.summary.totalLines : 0).toFixed(1) + '%').join(' · ') || t.none
  const files = report.topChanges.map(({path,count,commits},i) =>
    (i+1) + '. ' + format(path) + ' · ' + t.changes + ' ' + count.toLocaleString(t.locale) + ' · ' + t.modified + ' ' + lastChange(report, commits))
  const { keys, lines } = report.languageGroups
  const last = lines.at(-1)
  const languages = shares(keys.map((key, i) => [key, last![i]]))
  return { directories: shares(report.topDirectories), languages, files }
}

export function markdownSummary(report: SelectionReport, patterns: string[], t: Labels) {
  const { repository, analysis, snapshots, summary } = report
  const { jump, age } = report.diagnosis
  const { directories, languages, files } = rankings(report, t, code)
  const other = report.otherLanguages
  const otherLines = report.languageGroups.keys.at(-1) === '' ? report.languageGroups.lines.at(-1)!.at(-1)! : 0
  const breakdown = otherLines > 0 && otherLines * 20 >= summary.totalLines
    ? ' (' + other.map(([key]) => code(key || t.unclassified)).join(', ') + ')' : ''
  const date = (i: number) => day(snapshots[i].effectiveTime)
  const span = (a: number, b: number) => date(a) + ' → ' + date(b)
  const number = (n: number) => n.toLocaleString(t.locale)
  const rules = [...new Set([...analysis.exclude, ...patterns])]
  const excluded = exclusions(rules)
  const scopes = analysis.include.filter(scope => {
    if (!rules.length) return true
    const prefix = scope.endsWith('/') ? scope : scope + '/'
    return report.paths.some(path => (path === scope || path.startsWith(prefix)) && !excluded(path))
  })
  return [
    '## ' + t.historySummary + ' · ' + code(repository.name),
    '', '- ' + t.branch + ' ' + code(repository.branch),
    '- ' + t.range + ' ' + history(report),
    ...(scopes.length ? ['- ' + t.scope + ' ' + scopes.map(code).join(', ')] : []),
    ...(rules.length ? ['- ' + t.excludedRules + ' ' + number(rules.length)] : []),
    '- ' + t.commits + ' ' + number(summary.commitCount) + ' · ' + t.files + ' ' + number(summary.fileCount) + ' · ' + t.lines + ' ' + number(summary.totalLines),
    '', '### ' + t.insights, '',
    '- ' + recentText(report.diagnosis, t),
    '- ' + t.largestJump + ' ' + (jump ? (jump.delta > 0 ? '+' : '') + number(jump.delta) + ' ' + t.lineUnit + ' (' + span(jump.index,jump.index+1) + ')' : '—'),
    '- ' + t.medianAge + ' ' + (age === null ? '—' : number(age) + ' ' + t.ageUnit),
    '- ' + t.topDirectories + ' · ' + directories,
    '- ' + t.topLanguages + ' · ' + languages + breakdown,
    '', '### ' + t.windowTop, '', ...(files.length ? files : [t.none])
  ].join('\n')
}
