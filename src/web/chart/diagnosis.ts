import type { Snapshot } from '../../shared/schema'
export function diagnose(snapshots: Snapshot[]) {
  const last = snapshots.at(-1)
  const years = snapshots.flatMap(s => Object.keys(s.cohortLines).filter(y => s.cohortLines[+y] > 0).map(Number))
  const first = years.length ? Math.min(...years) : undefined
  const total = last?.totalLines ?? 0
  const early = total && first !== undefined ? ((last!.cohortLines[first] ?? 0) + (last!.cohortLines[first + 1] ?? 0)) / total : null
  let jump: { index: number; delta: number } | undefined
  snapshots.slice(1).forEach((s, i) => {
    const delta = s.totalLines - snapshots[i].totalLines
    if (!jump || Math.abs(delta) > Math.abs(jump.delta)) jump = { index: i, delta }
  })
  const current = last ? new Date(last.effectiveTime * 1000).getUTCFullYear() : 0
  let sum = 0, age: number | null = null
  const ages = Object.entries(last?.cohortLines ?? {}).map(([y, n]) => ({ age: Math.max(0, current - +y), n })).sort((a,b) => a.age-b.age)
  for (const entry of ages) { sum += entry.n; if (total && sum >= total / 2) { age = entry.age; break } }
  return { total, first, early, jump, age, future: Object.keys(last?.cohortLines ?? {}).some(y => +y > current) }
}

// 排除缓存的路径已脱敏；无对象 ID 时只按类型汇总，不推测为同一个文件。
export function excludedGroups(report: import('../../shared/schema').StrataReport) {
  const groups = new Map<string, { reason: import('../../shared/schema').Noise['reason']; paths: number[]; peak: number; slices: number[]; intervals: number[] }>()
  for (const noise of report.noise.filter(n => n.excluded)) {
    const paths = [...noise.paths].sort((a,b) => a-b)
    const key = noise.reason + ':' + paths.join(',')
    let group = groups.get(key)
    if (!group) { group = { reason: noise.reason, paths, peak: 0, slices: [], intervals: [] }; groups.set(key, group) }
    group.peak = Math.max(group.peak, noise.lines)
    if (!group.slices.includes(noise.slice)) group.slices.push(noise.slice)
    if (noise.slice > 0 && report.attribution.some(a => a.scope === 'cache' && a.interval === noise.slice - 1) && !group.intervals.includes(noise.slice-1)) group.intervals.push(noise.slice-1)
  }
  return [...groups.values()].map(g => ({ ...g, slices: g.slices.sort((a,b) => a-b) }))
}
