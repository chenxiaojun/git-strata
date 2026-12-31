import type { Snapshot, StrataReport } from '../../shared/schema.js'
import { exclusions } from '../../shared/exclusions.js'
import type { Labels } from '../i18n/en.js'

const yearSeconds = 365 * 86400

// 仅对选区末片回放文件状态。缺少精确来源时间的旧数据不按自然年估算。
export function recentCode(report: StrataReport, end: number, patterns: string[]) {
  const snapshot = report.snapshots[end]
  const files = new Map<string, number>(), ids = new Set<number>()
  const excluded = exclusions(patterns)
  let lines = 0
  if (!snapshot?.totalLines || !report.events.length) return
  for (const [id, events] of report.events.entries()) {
    const stateId = events.findLast(([slice]) => slice <= end)?.[1]
    if (stateId == null || excluded(report.paths[id])) continue
    const state = report.states[stateId]
    if (!state.origins.length && Object.keys(state.lines).length) return
    let count = 0
    for (const [i, origin] of state.origins.entries()) {
      const time = report.commits[origin].authoredAt
      if (time == null || (state.origins.length > 1 && !state.originLines)) return
      const age = snapshot.timestamp - time
      if (age < 0 || age > yearSeconds) continue
      count += state.originLines?.[i] ?? state.lines[report.commits[origin].authorYear]
      ids.add(origin)
    }
    if (count) files.set(report.paths[id], count)
    lines += count
  }
  return { files, commits: [...ids], lines }
}

export function recentText(d: ReturnType<typeof diagnose>, t: Labels) {
  return t.recentCode + ' ' + (d.recent === null ? '—' : (d.recent * 100).toFixed(1) + '%')
    + (d.shortRange ? ' · ' + t.shortRange : '')
}

export function diagnose(snapshots: Snapshot[], recentLines?: number, start = snapshots[0]?.effectiveTime) {
  const last = snapshots.at(-1)
  const total = last?.totalLines ?? 0
  const current = last ? new Date(last.effectiveTime * 1000).getUTCFullYear() : 0
  const recent = total && recentLines != null ? recentLines / total : null
  const shortRange = !!last && last.effectiveTime - start < yearSeconds
  let jump: { index: number; delta: number } | undefined
  snapshots.slice(1).forEach((s, i) => {
    const delta = s.totalLines - snapshots[i].totalLines
    if (!jump || Math.abs(delta) > Math.abs(jump.delta)) jump = { index: i, delta }
  })
  let sum = 0, age: number | null = null
  const ages = Object.entries(last?.cohortLines ?? {}).map(([y, n]) => ({ age: Math.max(0, current - +y), n })).sort((a,b) => a.age-b.age)
  for (const entry of ages) { sum += entry.n; if (total && sum >= total / 2) { age = entry.age; break } }
  return { total, recent, shortRange, jump, age, future: Object.keys(last?.cohortLines ?? {}).some(y => +y > current) }
}

// 排除缓存的路径已脱敏；无对象 ID 时只按类型汇总，不推测为同一个文件。
export function excludedGroups(report: import('../../shared/schema.js').StrataReport) {
  const groups = new Map<string, { reason: import('../../shared/schema.js').Noise['reason']; paths: number[]; peak: number; slices: number[]; intervals: number[] }>()
  for (const noise of report.noise.filter(n => n.excluded)) {
    const paths = [...noise.paths].sort((a,b) => a-b)
    const key = noise.reason + ':' + paths.join(',')
    let group = groups.get(key)
    if (!group) { group = { reason: noise.reason, paths, peak: 0, slices: [], intervals: [] }; groups.set(key, group) }
    group.peak = Math.max(group.peak, noise.lines)
    if (!group.slices.includes(noise.slice)) group.slices.push(noise.slice)
    if (noise.slice > 0 && !group.intervals.includes(noise.slice-1)) group.intervals.push(noise.slice-1)
  }
  return [...groups.values()].map(g => ({ ...g, slices: g.slices.sort((a,b) => a-b) }))
}
