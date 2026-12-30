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
  const report = { ...normal, noise: normal.snapshots.map((_,slice) => ({ slice, reason: 'large_cache' as const, lines: 72690, paths: [], excluded: true })) }
  expect(excludedGroups(report)).toHaveLength(1)
  expect(excludedGroups(report)[0].slices).toHaveLength(32)
  for (const t of [en,zh]) {
    const root = document.createElement('div')
    const app = createApp(DiagnosisBar, { report, original: report, diagnosis: diagnose(report.snapshots), chinese: t === zh, t })
    app.mount(root)
    try {
      expect(root.querySelectorAll('.noise-group')).toHaveLength(1)
      expect(root.textContent).toContain('72,690')
      expect(root.textContent).not.toContain('large_cache')
      expect(root.textContent).toContain(t.large_cache)
      expect(root.textContent).toContain(t.ageUnit)
      expect(root.textContent).toContain('2018–2019')
      expect(root.textContent).toMatch(/20\d\d-\d\d/)
      expect(root.textContent).not.toMatch(/Default \/ 默认|默认 · 0/)
      expect(root.textContent).toContain(t.ignoreLabel)
    } finally { app.unmount() }
  }
})
