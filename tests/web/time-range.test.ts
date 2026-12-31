// @vitest-environment happy-dom
import { expect, test } from 'vitest'
import { createApp, nextTick } from 'vue'
import App from '../../src/web/App.vue'
import { normal } from '../fixtures/report'
import { geometry } from '../../src/web/chart/geometry'

test('时间轴限制最少两个切片，同步刷新洞察和标记', async () => {
  const root = document.createElement('div')
  const commits = normal.cohorts.map(authorYear => {
    const time = Date.UTC(authorYear,0,1)/1000
    return { sha: String(authorYear), authorYear, authoredAt: time, committedAt: time, subject: '', merge: false }
  })
  const report: typeof normal = { ...normal, commits, paths: ['file.ts'],
    states: normal.snapshots.map(s => ({ lines: s.cohortLines,
      origins: Object.keys(s.cohortLines).map(year => normal.cohorts.indexOf(+year)),
      originLines: Object.values(s.cohortLines) })),
    events: [normal.snapshots.map((_,i) => [i,i])] }
  const app = createApp(App, { report })
  app.mount(root)
  try {
    const [start,end] = root.querySelectorAll('input[type=range]') as NodeListOf<HTMLInputElement>
    const move = async (input: HTMLInputElement, value: number) => {
      input.value = String(value)
      input.dispatchEvent(new Event('input'))
      await nextTick()
    }
    const metrics = () => [...root.querySelectorAll('.metrics b')].map(el => el.textContent)
    const original = metrics()
    await move(end, 1)
    await move(start, 8)
    expect(start.value).toBe('0')
    expect(metrics()).toEqual(['100.0%', '+2,860 lines', '0 years'])
    expect(root.querySelectorAll('.fault')).toHaveLength(normal.faults.filter(f => f.interval === 0).length)
    root.querySelector<HTMLButtonElement>('.time-range button')!.click()
    await nextTick()
    expect(metrics()).toEqual(original)
  } finally { app.unmount() }
})

test.each([false,true])('末端色带高度恰好 16px 可标注，更薄时隐藏，标签间距足够 %s', percent => {
  const snap = { ...normal.snapshots[0], totalLines: 100, cohortLines: { 2018: 16, 2019: 16, 2020: 15, 2021: 53 } }
  const { labels } = geometry([snap], [2018,2019,2020,2021], 200, 100, percent)
  expect(labels.map(l => l.year)).toEqual([2018,2019,2021])
  expect(labels[0].y - labels[1].y).toBeCloseTo(16)
})
