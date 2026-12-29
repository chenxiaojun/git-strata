import type { Fault, FaultPolicy, Snapshot, StrataReport } from './schema.js'

export const policy: FaultPolicy = {
  small: 2000, large: 10000, minLines: 500, maxFloor: 1500,
  smallRate: 0.30, rate: 0.15, velocity: 1800,
  bulkLines: 20000, bulkRate: 0.5, groupDays: 14
}

type Endpoint = Pick<Snapshot, 'totalLines' | 'effectiveTime' | 'sha'>

export function detect(prev: Endpoint, curr: Endpoint, interval: number, p = policy) {
  const before = prev.totalLines, after = curr.totalLines
  const delta = after - before, amount = Math.abs(delta)
  const days = Math.max(1, (curr.effectiveTime - prev.effectiveTime) / 86400)
  const base = Math.max(before, p.small)
  // 小仓连续过渡，大仓仍沿用 15% 与 1500 行下限。
  const weight = Math.min(1, (base - p.small) / (p.large - p.small))
  const threshold = p.smallRate - (p.smallRate - p.rate) * weight
  const floor = Math.max(p.minLines, Math.ceil(Math.min(base, p.large) * p.maxFloor / p.large))
  const lines30 = amount * 30 / days
  const rate30 = lines30 / base
  const reasons: Fault['reasons'] = []
  let kind: Fault['kind'] = 'change'
  if (amount >= p.bulkLines && amount >= base * p.bulkRate) {
    kind = delta > 0 ? 'bulk_import' : 'bulk_removal'
    reasons.push('bulk')
  } else if (before && amount >= floor) {
    if (rate30 > threshold) reasons.push('rate')
    if (lines30 >= p.velocity) reasons.push('velocity')
  }
  if (!reasons.length) return
  return { interval, group: -1, marker: true, from: prev.sha, to: curr.sha, before, after, delta,
    rate: before ? amount / before : null, base, floor, threshold, days, rate30, lines30, reasons, kind }
}

// 合组只影响标记。组员、代表均引用原始切片区间，不能用过滤后的数组下标。
export function groupFaults(faults: Fault[], snapshots: Snapshot[], p = policy) {
  const groups: StrataReport['faultGroups'] = []
  const end = (i: number) => snapshots[i + 1].effectiveTime
  let representative: Fault | undefined
  for (const fault of faults) {
    const group = groups.at(-1)
    const i = fault.interval
    if (!group || !representative || group.members.at(-1)! + 1 !== i ||
        Math.sign(fault.delta) !== Math.sign(representative.delta) ||
        end(i) - end(group.members[0]) > p.groupDays * 86400) {
      groups.push({ representative: i, members: [i] })
      representative = fault
    } else {
      group.members.push(i)
      if (fault.kind === representative.kind ? Math.abs(fault.delta) > Math.abs(representative.delta)
        : fault.kind !== 'change') {
        group.representative = i
        representative = fault
      }
    }
    fault.group = groups.length - 1
  }
  for (const fault of faults) fault.marker = groups[fault.group].representative === fault.interval
  return groups
}
