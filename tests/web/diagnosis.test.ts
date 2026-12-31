// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { diagnose } from '../../src/web/chart/diagnosis'
import { normal, zero } from '../fixtures/report'
test('零行指标不可用；跃迁并列取最早', () => {
  expect(diagnose(zero.snapshots).age).toBeNull()
  expect(diagnose(zero.snapshots).early).toBeNull()
  const snaps = normal.snapshots.slice(0,3).map((s,i) => ({ ...s, totalLines: 10+i*10 }))
  expect(diagnose(snaps).jump).toEqual({ index: 0, delta: 10 })
})

test('早期两年按日历年缺年计零，未来年份年龄下限零', () => {
  const s = { ...normal.snapshots[0], effectiveTime: Date.UTC(2024,0,1)/1000, totalLines: 100, cohortLines: { 2020: 20, 2022: 20, 2025: 60 } }
  expect(diagnose([s])).toMatchObject({ first: 2020, early: .2, age: 0, future: true })
  expect(diagnose([])).toMatchObject({ total: 0, early: null, age: null })
})


test('默认缓存跨切片聚合、格式化及双语事实与单位', async () => {
  const { createApp } = await import('vue')
  const { default: DiagnosisBar } = await import('../../src/web/components/DiagnosisBar.vue')
  const { excludedGroups } = await import('../../src/web/chart/diagnosis')
  const { en } = await import('../../src/web/i18n/en')
  const { zh } = await import('../../src/web/i18n/zh')
  const report = { ...normal, noise: normal.snapshots.map((_,slice) => ({ slice, reason: 'large_cache' as const, lines: 48000, paths: [], excluded: true })) }
  expect(excludedGroups(report)).toHaveLength(1)
  expect(excludedGroups(report)[0].slices).toHaveLength(32)
  for (const t of [en,zh]) {
    const root = document.createElement('div')
    const app = createApp(DiagnosisBar, { report, original: report, diagnosis: diagnose(report.snapshots), chinese: t === zh, t })
    app.mount(root)
    try {
      expect(root.querySelectorAll('.noise-group')).toHaveLength(1)
      expect(root.querySelector('.diagnosis > p')).toBeNull()
      expect(root.querySelector('.filtered-noise summary')!.textContent).toBe(t.filtered)
      const cards = root.querySelectorAll('.metrics button')
      expect(cards).toHaveLength(3)
      for (const [i, label] of [t.earlyYears, t.largestJump, t.medianAge].entries())
        expect(cards[i].textContent).toContain(label)
      expect(root.querySelector('.metrics')!.textContent).not.toContain(t.total)
      expect(root.textContent).toContain('48,000')
      expect(root.textContent).not.toContain('large_cache')
      expect(root.textContent).toContain(t.large_cache)
      expect(root.textContent).toContain(t.ageUnit)
      expect(root.textContent).toContain('2018–2019')
      expect(root.textContent).toMatch(/20\d\d-\d\d/)
      expect(root.textContent).not.toMatch(/Default \/ 默认|默认 · 0/)
      expect(root.querySelector('.diagnosis > small')).toBeNull()
    } finally { app.unmount() }
  }
})

// 覆盖两种语言、全部状态、空候选及已保留候选。
test('归因覆盖状态矩阵 EN/ZH、限制、进度及候选保留', async () => {
  const { createApp } = await import('vue')
  const { en } = await import('../../src/web/i18n/en')
  const { zh } = await import('../../src/web/i18n/zh')
  const { default: Component } = await import('../../src/web/components/DiagnosisBar.vue')
  const states = ['complete', 'partial', 'timeout', 'skipped', undefined, 'invalidated'] as const
  for (const t of [en, zh]) for (const status of states) for (const candidates of [false, true]) {
    const fault = normal.faults[0]
    const candidate = { sha: 'abcdef1234567890', added: 4, deleted: 1, net: 3 }
    const a = status ? { interval: fault.interval, scope: 'cache' as const, status, limits: ['total_time', 'trigger_paths', 'rename_boundary', 'window_candidates', 'candidates', 'shallow', 'time', 'output', 'total_output', 'triggers'], enumerated: 17, processed: 9, eligible: 1, pathIds: [], top: candidates ? [candidate] : [], ...(candidates ? { trigger: candidate } : {}) } : undefined
    const report = { ...normal, attribution: a ? [a] : [], noise: [{ slice: fault.interval+1, reason: 'large_cache' as const, lines: 73000, paths: [], excluded: true }] }
    const root = document.createElement('div')
    const app = createApp(Component, { report, original: report, diagnosis: diagnose(report.snapshots), chinese: t === zh, t })
    app.mount(root)
    try {
      const text = root.textContent!
      const labels = { complete: t.attributionComplete, partial: t.attributionPartial, timeout: t.attributionTimeout, skipped: t.attributionSkipped, invalidated: t.attributionInvalidated }
      expect(text).toContain(status ? labels[status] : t.attributionMissing)
      if (status && ['partial','timeout','skipped'].includes(status)) {
        expect(text).toContain(t.attributionProgress + ': 17 / 9')
        for (const key of ['limitTotalTime','limitPaths','limitRename','limitWindowCandidates','limitCandidates','limitShallow','limitTime','limitOutput','limitTotalOutput','limitTriggers'] as const) expect(text).toContain(t[key])
      }
      expect(text).not.toMatch(/total_time|trigger_paths|rename_boundary|window_candidates|total_output/)
      if (status === 'complete' && !candidates) expect(text).toContain(t.attributionEmpty)
      if (status && status !== 'invalidated' && candidates) expect(text).toContain('abcdef12')
      if (!status || status === 'invalidated') expect(text).not.toContain('abcdef12')
    } finally { app.unmount() }
  }
})

test('单年历史不重复累计，未来写入年份不能推高早期上限', () => {
  const s = { ...normal.snapshots[0], effectiveTime: Date.UTC(2025,0,8)/1000, totalLines: 100 }
  expect(diagnose([{ ...s, cohortLines: { 2025: 100 } }])).toMatchObject({ earlyYears: [2025], early: 1 })
  expect(diagnose([{ ...s, cohortLines: { 2025: 70, 2026: 30 } }])).toMatchObject({ earlyYears: [2025], early: .7, future: true })
})
