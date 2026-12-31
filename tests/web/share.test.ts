import { expect, test } from 'vitest'
import { createProjection, project } from '../../src/shared/projection'
import { shareHtml } from '../../src/web/export/share'
import { selection, type Range } from '../../src/web/chart/view'
import { markdownSummary as render } from '../../src/web/export/summary'
import { en } from '../../src/web/i18n/en'
import { zh } from '../../src/web/i18n/zh'
import { normal } from '../fixtures/report'

function markdownSummary(source: typeof report, patterns: string[], range: Range, t: typeof en) {
  const index = createProjection(source)
  return render(selection(index(patterns), range, patterns, index), patterns, t)
}

const slot = '<script id="strata-data" type="application/json">null</script>'
const paths = ['classified/private.ts','src/main.ts','src/a.py']
const commits = normal.snapshots.slice(0,3).map((s,i) => ({
  sha: s.sha, authorYear: 2018, committedAt: s.timestamp, subject: 'confidential-title-' + i, merge: false
}))
const report = project({
  ...normal, commits, paths, snapshots: normal.snapshots.slice(0,3),
  repository: { ...normal.repository, remoteUrl: 'http://private.internal/o/r/commit/{sha}' },
  analysis: { ...normal.analysis, include: ['src/', 'classified/'], exclude: ['ignored/**'] },
  states: [10,3,1,5].map((n,i) => ({ lines: { 2018: n }, origins: [Math.min(i,2)] })),
  events: [[[0,0]],[[0,1],[2,3]],[[1,2]]], intervals: [[1],[2]],
  touches: paths.map((path,i) => ({path, commits: [i]})),
  modifications: [{ path: paths[0], commits: [0] }, { path: paths[1], commits: [1,2] }]
})
const exclusions = ['classified/**']
const prefs = { dark: false, chinese: true, exclusions }
const options = { trim: true, hideTitles: true, hideRemote: true }

test('裁剪后源码无私有路径、标题、域名和旧偏好，引用连续，原始数据不变', () => {
  const html = shareHtml(slot, report, prefs, options)
  expect(html).not.toMatch(/classified|ignored|confidential-title|private\.internal/)
  const data = JSON.parse(html.slice(slot.indexOf('>')+1,html.lastIndexOf('<')))
  expect(data.sanitized).toBe(true)
  expect(data.commits.map((c: {sha:string}) => c.sha)).toEqual(commits.slice(1).map(c => c.sha))
  expect(data.preferences.exclusions).toEqual([])
  expect(data.intervals).toEqual([[0],[1]])
  expect(data.states).toHaveLength(3)
  expect(project(data).snapshots).toEqual(data.snapshots)
  expect(project(data,['src/main.ts']).summary.totalLines).toBe(1)
  expect(report.commits[0].subject).toBe('confidential-title-0')
  expect(report.repository.remoteUrl).toBeTruthy()
})
test('三个分享设置独立生效', () => {
  const html = shareHtml(slot,report,prefs,{ ...options, hideTitles:false, hideRemote:false })
  expect(html).not.toMatch(/classified|confidential-title-0/)
  expect(html).toContain('confidential-title-1')
  expect(html).toContain('private.internal')
  const titles = shareHtml(slot,report,prefs,{ ...options, trim:false, hideRemote:false })
  expect(titles).not.toContain('confidential-title')
  expect(titles).toContain(paths[0])
  expect(titles).toContain('private.internal')
})
test('摘要遵循选区、投影、语言和修改次数，覆盖未达热点阈值的文件', () => {
  const visible = project(report, exclusions)
  const md = markdownSummary(visible,exclusions,[0,1],zh)
  for (const part of ['atlas-core','main','src/','已排除规则数 2','仓库代码演化摘要','2018-01-01 → 2018-04-01','提交数 1','文件数 2','当前代码行数 4',
    '当前行中早期代码占比 100.0%', '最大单次变动 +1','代码中位年龄 0','`src/` 100.0%', '`TypeScript` 75.0%', '`Python` 25.0%', '`src/main.ts` · 修改次数 1'])
    expect(md).toContain(part)
  expect(md).not.toMatch(/classified|ignored/)
  const english = markdownSummary(visible,exclusions,[0,2],en)
  expect(english).toContain('Repository history summary')
  expect(english).toContain('Exclusion rules 2')
  expect(english).toContain('Current lines 6')
  expect(english).toContain('Changes 2')
  expect(english).not.toMatch(/confidential|private.internal/)
})

test('混合提交的标题不能带出排除路径或远端主机', () => {
  const mixed = { ...report, commits: commits.map(c => ({ ...c, subject: 'move classified/private.ts from private.internal' })) }
  const html = shareHtml(slot,mixed,prefs,{ ...options, hideTitles:false })
  expect(html).not.toMatch(/classified|private.internal/)
})

test('摘要优先展示五种具体语言，未知与剩余语言统一汇总到末尾', () => {
  const paths = ['a.ts','b.py','c.lua','d.tcl','e.h','f.hpp','README','unknown.xyz']
  const source = project({ ...report, paths,
    states: [10,9,8,7,6,5,20,30].map(n => ({ lines: { 2018: n }, origins: [] })),
    events: paths.map((_,i) => [[0,i]]), touches: [], modifications: [], hotspots: [] })
  for (const t of [en,zh]) {
    const line = markdownSummary(source,[],[0,2],t).split('\n').find(line => line.startsWith('- ' + t.topLanguages))!
    expect(line).toBe('- ' + t.topLanguages + ' · `TypeScript` 10.5% · `Python` 9.5% · `Lua` 8.4% · `Tcl` 7.4% · `C` 6.3% · `' + t.other + '` 57.9%')
  }
  const unknown = project({ ...source, paths: ['README','a.unknown'], events: [[[0,0]],[[0,0]]] })
  expect(markdownSummary(unknown,[],[0,2],en)).toContain('Top languages · `Other` 100.0%')
})

test('八种脱敏组合逐项记录，二次导出不丢失也不虚增动作', () => {
  for (let mask = 0; mask < 8; mask++) {
    const flags = { trim: !!(mask & 1), hideTitles: !!(mask & 2), hideRemote: !!(mask & 4) }
    const html = shareHtml(slot, report, prefs, flags)
    const data = JSON.parse(html.slice(slot.indexOf('>')+1,html.lastIndexOf('<')))
    expect(data.redactions).toEqual(mask ? flags : undefined)
    expect(html.includes(paths[0])).toBe(!flags.trim)
    expect(html.includes('private.internal')).toBe(!flags.hideRemote)
    expect(html.includes('confidential-title-1')).toBe(!flags.hideTitles)
    expect(data.preferences.exclusions).toEqual(flags.trim ? [] : exclusions)
    const again = shareHtml(slot, data, data.preferences, { trim:false, hideTitles:false, hideRemote:false })
    expect(again).toBe(html)
  }
})

test('选区按起点和区间去重，保留删除与合并触及，排空后计零', () => {
  const source = {
    ...report, commits: commits.map((c,i) => ({ ...c, merge: i === 2 })),
    events: report.events.map((row,i) => i ? row : [...row, [2,null] as [number,null]]),
    touches: [{ path:paths[0], commits:[0,2] }, { path:paths[1], commits:[1,2] }, { path:paths[2], commits:[1] }]
  }
  const index = createProjection(source)
  const read = (patterns: string[]) => selection(index(patterns),[1,2],patterns,index).summary.commitCount
  expect(read([])).toBe(2)
  expect(read(['src/**'])).toBe(1)
  expect(read([paths[0],paths[1]])).toBe(1)
  expect(read(['**'])).toBe(0)
})

test('排除最高频后按路径打破并列，选区只取五项', () => {
  const modifications = ['z','f','e','d','c','b','a'].map(path => ({path, commits: path === 'z' ? [1,2] : [1]}))
  const index = createProjection({ ...report, modifications })
  expect(selection(index(['z']),[1,2],['z'],index).topChanges).toEqual([['a',1],['b',1],['c',1],['d',1],['e',1]])
})
