import { expect, test } from 'vitest'
import { sample } from '../../src/core/sampling.js'
import { hotspots } from '../../src/core/faults.js'
import { detect, groupFaults } from '../../src/shared/fault-policy.js'
import { rank, rankChanges } from '../../src/shared/projection.js'
import type { Fault, Snapshot } from '../../src/shared/schema.js'

const snap = (totalLines: number, day: number): Snapshot => ({
  sha: String(day), timestamp: day * 86400, effectiveTime: day * 86400, totalLines,
  fileCount: 0, cohortLines: {}, drilldown: {}
})

test.each([
  [0,0,1], [0,1,1], [1,1,1], [10,-10,1], [2000,600,30], [3000,843,30],
  [5000,1218,30], [10000,1500,30], [18857,6600,120], [18857,6600,135],
  [100000,2000,34], [100000,0,1], [2000,499,1]
])('基数 %i、净差 %i、%i 天不触发', (b,d,t) => {
  expect(detect(snap(b,0), snap(b+d,t), 0)).toBeUndefined()
})

test.each([
  [2000,601,30], [3000,844,30], [5000,1219,30], [9999,1600,30],
  [9999,3000,30], [10000,1600,30], [2000,500,0]
])('平滑小仓门槛 %i、净差 %i、%i 天', (b,d,t) => {
  const result = detect(snap(b,0), snap(b+d,t), 0)!
  expect(result.kind).toBe('change')
  expect(result.reasons).toContain('rate')
  expect(result.days).toBe(Math.max(1,t))
})

test('大仓速度独立触发，批量引入和移除对称，零基数比例为空', () => {
  for (const d of [-2000,1800,2000])
    expect(detect(snap(100000,0),snap(100000+d,30),0)).toMatchObject({ reasons:['velocity'], delta:d })
  expect(detect(snap(50000,0),snap(75000,500),0)?.kind).toBe('bulk_import')
  expect(detect(snap(40000,0),snap(20000,500),0)?.kind).toBe('bulk_removal')
  expect(detect(snap(40000,0),snap(20001,500),0)).toBeUndefined()
  expect(detect(snap(0,0),snap(20000,1),0)).toMatchObject({ rate:null, kind:'bulk_import' })
})

test('合组保留原始区间，组首尾不超过 14 天，反向和不连续分开', () => {
  const snapshots = [10000,10001,12001,42001,45001,48001,20001,20002,18002].map((n,i) => snap(n,i*7))
  const faults: Fault[] = []
  for (let i=0; i<snapshots.length-1; i++) {
    const f = detect(snapshots[i],snapshots[i+1],i)
    if (f) faults.push({ ...f, ...rank(new Map()), commits:[] })
  }
  expect(groupFaults(faults,snapshots)).toEqual([
    { representative:2, members:[1,2,3] }, { representative:4, members:[4] },
    { representative:5, members:[5] }, { representative:7, members:[7] }
  ])
  expect(faults.map(f=>f.group)).toEqual([0,0,0,1,2,3])
})

test('前 5% 向上取整、阈值并列全部纳入、至少 5 次', () => {
  const paths = new Map<string, number[]>()
  expect(hotspots(paths)).toEqual([])
  for (let i = 0; i < 21; i++) paths.set(String(i), Array(i === 0 ? 8 : i < 3 ? 7 : 5).fill(1))
  expect(hotspots(paths).map(h => [h.count, h.cutoff])).toEqual([[8,7], [7,7], [7,7]])
  expect(hotspots(new Map([['a', Array(4).fill(1)]]))).toEqual([])
})

test('文件与目录按绝对净变化取 Top 10，目录先抵消增减', () => {
  const files = new Map([['src/a', -50], ['src/b', 49]])
  for (let i = 1; i <= 12; i++) files.set(`dir${i}/x`, i)
  const result = rank(files)
  expect(result.files).toHaveLength(10)
  expect(result.files[0].lines).toBe(-50)
  expect(result.directories).toHaveLength(10)
  expect(result.directories[0].lines).toBe(12)
})

test('同一十年历史取 12、36、72 片，长窗可能稀释 2K 短时变化', () => {
  const history = Array.from({length:3651}, (_,day) => ({
    committedAt: day * 86400, authorYear: 2020, sha: String(day), subject: ''
  }))
  for (const count of [12,36,72]) {
    const points = sample(history,count)
    expect(points).toHaveLength(count)
    const i = points.findIndex(day => day >= 1800)
    const before = snap(100000,points[i-1])
    expect(detect(before,snap(102000,points[i]),i-1)).toBeUndefined()
    expect(detect(before,snap(170000,points[i]),i-1)?.kind).toBe('bulk_import')
  }
})

test('断层目录在截取前十前合并单链，保留分叉和有直属改动的目录', () => {
  const changes = new Map([['deps/jemalloc/src/a.c',100],['deps/readme',0],
    ['lib/a/x',20],['lib/b/y',2],['lib/b/z',-2],['app/main',1],['app/ui/a',8]])
  for (let i=0; i<10; i++) changes.set('d'+i+'/x', 2)
  const result = rankChanges(changes)
  expect(result.directories).toHaveLength(10)
  expect(result.directories.map(d => d.path)).toEqual([
    'deps/jemalloc/src','lib','lib/a','app','app/ui','d0','d1','d2','d3','d4'
  ])
  expect(result.directoryTotal).toBe(15)
  expect(result.files).toEqual(rank(changes).files)
})
