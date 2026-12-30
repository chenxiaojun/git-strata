// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { createApp, nextTick } from 'vue'
import DrillDrawer from '../../src/web/components/DrillDrawer.vue'
import { normal } from '../fixtures/report'
import { en } from '../../src/web/i18n/en'
import type { StrataReport } from '../../src/shared/schema'
test('Merge 开关保留主线触发点并准确显示隐藏与截断计数', async () => {
  const commits = Array.from({ length: 105 }, (_,i) => ({ sha: i.toString(16).padStart(40,'0'), authorYear: 2020, committedAt: i, subject: 'revision '+i, merge: i >= 103 }))
  const fault = { ...normal.faults[0], commits: commits.map(c => c.sha) }
  const trigger = { sha: commits[104].sha, added: 1, deleted: 0, net: 1 }
  const report: StrataReport = { ...normal, commits, faults: [fault], attribution: [{
    interval: fault.interval, scope: 'window', status: 'complete', limits: [], enumerated: 105, processed: 105, eligible: 103, pathIds: [], top: [], trigger
  }] }
  const root = document.createElement('div'); document.body.append(root)
  const app = createApp(DrillDrawer, { report, fullReport: report, selection: { kind: 'fault', from: fault.from, to: fault.to }, t: en })
  app.mount(root)
  try {
    expect(root.querySelectorAll('.commit')).toHaveLength(100)
    expect(root.textContent).toContain('Hide Merge commits (1)')
    expect(root.textContent).toContain('Showing 100 / 105')
    expect(root.querySelector('.commit p')?.textContent).toBe('revision 104')
    const toggle = root.querySelector('input')!
    toggle.click(); await nextTick()
    expect(root.textContent).toContain('Hide Merge commits (0)')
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
      if (kind === 'layer') expect(root.querySelector('.rank-heading')!.textContent).toBe('行数')
      expect(root.textContent).not.toMatch(/\bNet\b|\bLines\b/)
      expect(root.querySelector('.commit-controls')!.previousElementSibling!.textContent).toContain(zh.related)
    } finally { app.unmount() }
  }
})
