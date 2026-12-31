// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import App from '../../src/web/App.vue'
import { empty, longSpan, normal, single, zero } from '../fixtures/report'
import { en } from '../../src/web/i18n/en'
import { zh } from '../../src/web/i18n/zh'

function render(report = normal) {
  const root = document.createElement('div')
  document.body.append(root)
  const onSelect = vi.fn()
  const app = createApp(App, { report, onSelect })
  app.mount(root)
  const get = (selector: string) => root.querySelector(selector)!
  const mouse = async (selector: string, type: string, clientX = 57) => {
    get(selector).dispatchEvent(new MouseEvent(type, { bubbles: true, clientX, clientY: 200 }))
    await nextTick()
  }
  return { root, get, mouse, onSelect, app }
}

let view: ReturnType<typeof render>
afterEach(() => {
  view.app.unmount()
  view.root.remove()
})

test('默认浅色英文，切换主题及语言不改变岩层坐标', async () => {
  view = render({ ...normal, repository: { ...normal.repository, shallow: true } })
  const { root, get, mouse } = view
  const path = get('.layer').getAttribute('d')
  expect(get('.branch').getAttribute('title')).toBe('This report covers the main branch. To switch branches, run git-strata --branch <name>.')
  expect(get('.branch').matches('button,select,[role=button]')).toBe(false)
  expect(get('.sheet').getAttribute('data-theme')).toBe('light')
  for (const label of [en.commits, en.shallow, en.cohorts, en.section, en.faults])
    expect(root.textContent).toContain(label)
  expect(root.querySelectorAll('.layer')).toHaveLength(normal.cohorts.length)
  expect(root.querySelectorAll('.fault')).toHaveLength(normal.faults.length)
  expect(get('.axes').textContent).not.toContain('KLOC')
  expect(get('.axes').textContent).toContain('20k')
  expect([...root.querySelectorAll('dt')].map(el => el.textContent)).toEqual(['Commits','Files','Current lines'])
  expect(get('.section-title').textContent).toContain(en.linesHint)
  await mouse('.theme', 'click')
  await mouse('.language', 'click')
  expect(get('.sheet').getAttribute('data-theme')).toBe('dark')
  expect(document.documentElement.lang).toBe('zh-CN')
  expect(get('.branch').getAttribute('title')).toBe('当前报告对应 main 分支；切换分支请运行 git-strata --branch <分支名>')
  for (const label of [zh.commits, zh.shallow, zh.cohorts, zh.section, zh.faults])
    expect(root.textContent).toContain(label)
  expect(get('.layer').getAttribute('d')).toBe(path)
})

test('悬停吸附最近切片并显示年份和行数，读数支持语言切换和离开清理', async () => {
  view = render()
  const { mouse, get, root } = view
  await mouse('.layer', 'mousemove')
  expect(get('.crosshair').textContent).toContain('20,780')
  expect(get('.crosshair').textContent).toContain('Written in 2018')
  await mouse('.language', 'click')
  await mouse('.layer', 'mousemove', 1031)
  expect(get('.crosshair').textContent).toContain('98,642')
  expect(get('.crosshair').textContent).toContain(zh.date)
  expect(get('.crosshair').textContent).toContain(zh.cohort)
  await mouse('.plot', 'mouseleave')
  expect(root.querySelector('.crosshair')).toBeNull()
})

test.each([0, 2])('忽略列表仅在生效时显示，条数 %i', async count => {
  view = render({ ...normal, analysis: { ...normal.analysis, ignoreRevs: { requested: true, count } } })
  for (const t of [en,zh]) {
    if (t === zh) await view.mouse('.language', 'click')
    expect(view.root.querySelector('.diagnosis > small')?.textContent).toBe(count ? t.ignored(count) : undefined)
  }
})

test('点击分别发出岩层年份与切片 SHA、断层区间起止 SHA', async () => {
  view = render()
  const { mouse, onSelect } = view
  await mouse('.layer', 'click')
  await mouse('.fault path', 'click')
  expect(onSelect.mock.calls).toEqual([
    [{ kind: 'layer', year: 2018, sha: normal.snapshots[0].sha }],
    [{ kind: 'fault', from: normal.faults[0].from, to: normal.faults[0].to }]
  ])
})

test.each([single, longSpan, normal])('有效画布与四边刻度不产生非有限坐标 %#', report => {
  view = render(report)
  expect(view.get('.plot').outerHTML).not.toMatch(/NaN|Infinity|undefined/)
  const marks = [...view.get('.ruler').querySelectorAll('path')].map(p => p.getAttribute('d'))
  expect(marks.some(mark => /v-3M.*v3$/.test(mark!))).toBe(true)
  expect(marks.some(mark => /h-3M.*h3$/.test(mark!))).toBe(true)
  expect(marks.some(mark => /v-9M.*v9$/.test(mark!))).toBe(true)
  expect(marks.some(mark => /h-9M.*h9$/.test(mark!))).toBe(true)
  expect(view.root.querySelectorAll('.legend button')).toHaveLength(report.cohorts.length)
})

test.each([[empty, en.empty, zh.empty], [zero, en.zero, zh.zero]] as const)('空状态区分仓库无提交与零行 %#', async (report, english, chinese) => {
  view = render(report)
  expect(view.get('.empty').textContent).toBe(english)
  await view.mouse('.language', 'click')
  expect(view.get('.empty').textContent).toBe(chinese)
  expect(view.root.innerHTML).not.toMatch(/NaN|Infinity|undefined/)
})
