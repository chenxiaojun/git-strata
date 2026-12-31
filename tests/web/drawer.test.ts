// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { createApp, nextTick } from 'vue'
import PathLabel from '../../src/web/components/PathLabel.vue'
import DrillDrawer from '../../src/web/components/DrillDrawer.vue'
import { normal } from '../fixtures/report'
import { en } from '../../src/web/i18n/en'
import type { StrataReport } from '../../src/shared/schema'
test('Merge 默认排除，主线触发点独立展示，切换重置分页', async () => {
  const commits = Array.from({ length: 105 }, (_,i) => ({ sha: i.toString(16).padStart(40,'0'), authorYear: 2020, committedAt: i, subject: 'revision '+i, merge: i >= 103 }))
  const fault = { ...normal.faults[0], commits: commits.map((_,i) => i) }
  const trigger = { sha: commits[104].sha, added: 1, deleted: 0, net: 1 }
  const report: StrataReport = { ...normal, commits, faults: [fault], attribution: [{
    interval: fault.interval, scope: 'window', status: 'complete', limits: [], enumerated: 105, processed: 105, eligible: 103, pathIds: [], top: [{ ...trigger, net: 12345 }], trigger
  }] }
  const root = document.createElement('div'); document.body.append(root)
  const app = createApp(DrillDrawer, { report, fullReport: report, selection: { kind: 'fault', from: fault.from, to: fault.to }, t: en })
  app.mount(root)
  try {
    expect(root.querySelectorAll('.commit')).toHaveLength(100)
    expect(root.textContent).toContain('Include merges (2)')
    expect(root.querySelector('.linked-commits')!.textContent).toContain('Linked commits · 103')
    expect(root.querySelector('.linked-commits small')!.textContent).toContain('2 merges hidden')
    expect(root.textContent!.indexOf(en.attributionComplete)).toBeGreaterThan(-1)
    expect(root.textContent!.indexOf(en.attributionComplete)).toBeLessThan(root.textContent!.indexOf('Mainline trigger'))
    expect(root.textContent).toContain('Mainline trigger')
    expect(root.textContent).toContain('+12,345')
    expect(root.textContent).not.toContain('Showing')
    expect(root.querySelector('.commit p')?.textContent).toBe('revision 102')
    const more = root.querySelector<HTMLButtonElement>('.more')!
    expect(more.textContent).toBe('Show more (3 remaining)')
    more.click(); await nextTick()
    expect(root.querySelectorAll('.commit')).toHaveLength(103)
    expect(root.querySelector('.more')).toBeNull()
    const toggle = root.querySelector('input')!
    toggle.click(); await nextTick()
    expect(root.textContent).toContain('Linked commits · 105')
    expect(root.querySelector('.linked-commits small')).toBeNull()
    expect(root.querySelectorAll('.commit')).toHaveLength(100)
    expect(root.querySelectorAll('.commit p')[1].textContent).toBe('revision 103')
  } finally { app.unmount(); root.remove() }
})

test('目录提示仅随目录列表显示，中文表头与提交控件顺序正确', async () => {
  const { zh } = await import('../../src/web/i18n/zh')
  const snap = normal.snapshots[0]
  const ranking = { files: [{ path: 'src/file.ts', lines: 100 }], directories: [{ path: 'src', lines: 100 }], fileTotal: 1, directoryTotal: 1, commits: [] }
  const report = { ...normal, snapshots: [{ ...snap, drilldown: { 2018: ranking } }], hotspots: [{ path: 'src/file.ts', count: 5, minimum: 5, cutoff: 5, percentile: .05, commits: [] }] }
  for (const kind of ['hotspot', 'layer'] as const) {
    const root = document.createElement('div')
    const selection = kind === 'hotspot' ? { kind, path: 'src/file.ts' } : { kind, sha: snap.sha, year: 2018 }
    const app = createApp(DrillDrawer, { report, selection, t: zh })
    app.mount(root)
    try {
      expect(root.textContent!.includes(zh.nestedHint)).toBe(kind === 'layer')
      if (kind === 'layer') {
        expect(root.querySelector('.rank-heading')!.textContent).toBe('行数')
        expect([...root.querySelectorAll('section h3')].map(el => el.textContent)).toEqual(['目录 · 前 10', '文件 · 前 10'])
        expect(zh.files).toBe('文件数')
        expect(root.querySelector('.drawer-head + .drawer-body .nested-hint')).toBeTruthy()
      }
      expect(root.textContent).not.toMatch(/\bNet\b|\bLines\b/)
      expect(root.querySelector('.commit-controls')).toBeNull()
      expect(root.textContent).toContain('关联提交 · 0')
    } finally { app.unmount() }
  }
})

// 覆盖两种语言、全部状态、空候选及已保留候选。
test('归因覆盖状态矩阵 EN/ZH、限制、进度及候选保留', async () => {
  const { createApp } = await import('vue')
  const { en } = await import('../../src/web/i18n/en')
  const { zh } = await import('../../src/web/i18n/zh')
  const { default: Component } = await import('../../src/web/components/DrillDrawer.vue')
  const states = ['complete', 'partial', 'timeout', 'skipped', undefined, 'invalidated'] as const
  for (const t of [en, zh]) for (const status of states) for (const candidates of [false, true]) {
    const fault = normal.faults[0]
    const candidate = { sha: 'abcdef1234567890', added: 4, deleted: 1, net: 3 }
    const a = status ? { interval: fault.interval, scope: 'window' as const, status, limits: ['total_time', 'trigger_paths', 'rename_boundary', 'window_candidates', 'candidates', 'shallow', 'time', 'output', 'total_output', 'triggers'], enumerated: 17, processed: 9, eligible: 1, pathIds: [], top: candidates ? [candidate] : [], ...(candidates ? { trigger: candidate } : {}) } : undefined
    const report = { ...normal, attribution: a ? [a] : [], noise: [{ slice: fault.interval+1, reason: 'large_cache' as const, lines: 73000, paths: [], excluded: true }] }
    const root = document.createElement('div')
    const app = createApp(Component, { report, fullReport: report, selection: { kind: 'fault', from: fault.from, to: fault.to }, t })
    app.mount(root)
    try {
      const text = root.textContent!
      const labels = { complete: t.attributionComplete, partial: t.attributionPartial, timeout: t.attributionTimeout, skipped: t.attributionSkipped, invalidated: t.attributionInvalidated }
      if (status === 'partial') {
        const hint = root.querySelector('.linked-commits .attribution-status')!
        expect(hint.textContent).toContain(t.manyFiles)
        expect(text).not.toContain(t.attributionPartial)
        expect(text).not.toContain(t.limitPaths)
      } else expect(text).toContain(status ? labels[status] : t.attributionMissing)
      if (status && ['partial','timeout','skipped'].includes(status)) {
        const coverage = status === 'partial' ? root.querySelector('.linked-commits small')!.getAttribute('title') : text
        expect(coverage).toContain(t.attributionProgress + ': 17 / 9')
        for (const key of ['limitTotalTime','limitPaths','limitRename','limitWindowCandidates','limitCandidates','limitShallow','limitTime','limitOutput','limitTotalOutput','limitTriggers'] as const) expect(coverage).toContain(t[key])
      }
      expect(text).not.toMatch(/total_time|trigger_paths|rename_boundary|window_candidates|total_output/)
      if (status === 'complete' && !candidates) expect(text).toContain(t.attributionEmpty)
      if (status && status !== 'invalidated' && candidates) expect(text).toContain('abcdef12')
      if (!status || status === 'invalidated') expect(text).not.toContain('abcdef12')
    } finally { app.unmount() }
  }
})

test('归因缺失进度字段以破折号降级', async () => {
  const { default: AttributionStatus } = await import('../../src/web/components/AttributionStatus.vue')
  const { zh } = await import('../../src/web/i18n/zh')
  for (const t of [en,zh]) {
    const root = document.createElement('div')
    const attribution = JSON.parse('{"status":"partial","limits":["total_time"],"top":[]}')
    const app = createApp(AttributionStatus, { attribution, t })
    app.mount(root)
    try {
      expect(root.textContent).toContain(t.attributionProgress+': — / —')
      expect(root.textContent).not.toMatch(/undefined|NaN|total_time/)
    } finally { app.unmount() }
  }
})


test('区间数字按整数行数与最多一位天数显示，断层类型标签双语对称', async () => {
  const { zh } = await import('../../src/web/i18n/zh')
  for (const t of [en, zh]) {
    const fault = { ...normal.faults[0], kind: 'change' as const, lines30: 10403.456, days: 12.345 }
    const root = document.createElement('div')
    const app = createApp(DrillDrawer, { report: { ...normal, faults: [fault] }, selection: { kind: 'fault', from: fault.from, to: fault.to }, t })
    app.mount(root)
    try {
      const readings = new Map([...root.querySelectorAll('.readings > div')].map(row => [row.querySelector('span')!.textContent, row.querySelector('b')!.textContent]))
      expect(readings.get(t.lines30)).toBe('10,403 / ≥ 1,800')
      expect(readings.has(t.locale === 'zh-CN' ? '最低行数' : 'Minimum lines')).toBe(true)
      expect(readings.get(t.days)).toBe('12.3')
      expect(readings.get(t.faultType)).toBe(t.change)
      expect(readings.has(t.faults)).toBe(false)
    } finally { app.unmount() }
  }
})

test.each([
  ['src/libs/dateUtil.js', 'src/libs/', 'dateUtil.js'],
  ['src/views/components/', 'src/views/', 'components/'],
  ['src/', '', 'src/'],
  ['root-file.vue', '', 'root-file.vue']
])('路径 %s 保留末段，未截断时点击不展开', async (path, prefix, tail) => {
  const root = document.createElement('div')
  const app = createApp(PathLabel, { path })
  app.mount(root)
  try {
    const label = root.querySelector('code')!
    expect(label.title).toBe(path)
    expect(label.querySelector('span')?.textContent ?? '').toBe(prefix)
    expect(label.querySelector('b')!.textContent).toBe(tail)
    expect(label.hasAttribute('tabindex')).toBe(false)
    label.click()
    await nextTick()
    expect(label.textContent).toBe(path)
    expect(label.classList.contains('short')).toBe(true)
  } finally { app.unmount() }
})
