import { languageOf } from '../../src/shared/dimensions'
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
  sha: s.sha, authorYear: 2018, authoredAt: s.timestamp, committedAt: s.timestamp, subject: 'confidential-title-' + i, merge: false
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
    '近 1 年代码占比 75.0% · 选区跨度不足 1 年', '最大单次变动 +1','代码中位年龄 0','`src/` 100.0%', '`TypeScript` 75.0%', '`Python` 25.0%', '`src/main.ts` · 修改次数 1'])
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

test('摘要展示所有入选语言，未知与剩余语言统一汇总到末尾', () => {
  const paths = ['a.ts','b.py','c.lua','d.tcl','e.h','f.hpp','README','unknown.xyz']
  const source = project({ ...report, paths,
    states: [10,9,8,7,6,5,20,30].map(n => ({ lines: { 2018: n }, origins: [] })),
    events: paths.map((_,i) => [[0,i]]), touches: [], modifications: [], hotspots: [] })
  for (const t of [en,zh]) {
    const line = markdownSummary(source,[],[0,2],t).split('\n').find(line => line.startsWith('- ' + t.topLanguages))!
    expect(line).toBe('- ' + t.topLanguages + ' · `Text` 21.1% · `TypeScript` 10.5% · `Python` 9.5% · `Lua` 8.4% · `Tcl` 7.4% · `C` 6.3% · `C++` 5.3% · `' + t.other + '` 31.6% (`.xyz`)')
  }
  const unknown = project({ ...source, paths: ['UNKNOWN','a.unknown'], events: [[[0,0]],[[0,0]]] })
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
  expect(selection(index(['z']),[1,2],['z'],index).topChanges).toEqual(
    ['a','b','c','d','e'].map(path => ({ path, count: 1, commits: [1] })))
})

test('包含目录、排除和裁剪后，摘要逐桶匹配图例峰值顺序和末片占比', () => {
  const paths = ['a.in','a.ac','a.conf','a.def','Makefile','a.ts','a.py','a.c','a.cpp','a.js','a.lua','a.rs','a.vue']
    .map(name => 'src/' + name)
  const source = project({ ...report, paths, analysis: { ...report.analysis, include: ['src'] },
    states: paths.map((_,i) => ({ lines: { 2018: i+1 }, origins: [] })),
    events: paths.map((_,i) => i === 12 ? [[0,i],[1,null]] : [[0,i]]),
    touches: [], modifications: [], hotspots: [] })
  const index = createProjection(source)
  for (const patterns of [[], ['src/a.rs'], ['src/a.in','src/a.js']]) {
    const filtered = index(patterns)
    for (const range of [[0,2],[1,2],[0,1]] as Range[]) {
      const chart = index.groups('language', range)
      expect(chart.keys.at(-1)).toBe('')
      expect(chart.keys.some(key => key.startsWith('.'))).toBe(false)
      const total = filtered.snapshots[range[1]].totalLines
      const entries = chart.keys.map((key,i) =>
        '`' + (key || 'Other') + '` ' + (100 * chart.lines.at(-1)![i] / total).toFixed(1) + '%')
      const members = paths.map((path,i) => [path,i] as const)
        .filter(([path,i]) => !patterns.includes(path) && (i !== 12 || range[1] === 0))
      const counts = new Map<string,number>()
      for (const [path,i] of members) {
        const key = languageOf(path) || '.def'
        if (!chart.top.includes(key)) counts.set(key,(counts.get(key) ?? 0) + i + 1)
      }
      const other = [...counts].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,3)
      const suffix = chart.lines.at(-1)!.at(-1)! * 20 >= total
        ? ' (' + other.map(([key]) => '`' + key + '`').join(', ') + ')' : ''
      const md = render(selection(filtered,range,patterns,index),patterns,en)
      expect(md.split('\n').find(line => line.startsWith('- Top languages'))).toBe('- Top languages · ' + entries.join(' · ') + suffix)
    }
  }
})

test('其他按未舍入的 5% 判断，只列出组内前三项', () => {
  const paths = ['a.ts','a.foo','a.bar','a.xyz','a.abc']
  for (const n of [950,951]) {
    const source = project({ ...report, paths,
      states: [n,20,15,10,5].map(lines => ({ lines: { 2018: lines }, origins: [] })),
      events: paths.map((_,i) => [[0,i]]), touches: [], modifications: [], hotspots: [] })
    const line = markdownSummary(source,[],[0,2],en).split('\n').find(s => s.startsWith('- Top languages'))
    expect(line).toBe('- Top languages · `TypeScript` 95.0% · `Other` 5.0%' + (n === 950 ? ' (`.foo`, `.bar`, `.xyz`)' : ''))
  }
})
