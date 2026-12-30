// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import App from '../../src/web/App.vue'
import { normal } from '../fixtures/report'
test('虚拟时钟回放固定坐标，切换视图与卸载清理定时器', async () => {
  vi.useFakeTimers()
  const interval = vi.spyOn(globalThis, 'setInterval')
  const clear = vi.spyOn(globalThis, 'clearInterval')
  const root = document.createElement('div'); document.body.append(root)
  const app = createApp(App, { report: normal })
  app.mount(root)
  try {
    const button = () => [...root.querySelectorAll('button')].find(b => /Play evolution|Pause|Resume|Replay/.test(b.textContent!))!
    const before = root.querySelector('.layer')!.getAttribute('d')
    button().click(); await nextTick()
    expect(interval).toHaveBeenCalledWith(expect.any(Function), 600)
    await vi.advanceTimersByTimeAsync(600); await nextTick()
    expect(root.querySelector('.layer')!.getAttribute('d')).toBe(before)
    button().click(); await nextTick()
    expect(clear).toHaveBeenCalledWith(interval.mock.results.at(-1)!.value)
    button().click(); await nextTick()
    const select = root.querySelector('select')!
    select.value = '1'; select.dispatchEvent(new Event('change', { bubbles: true })); await nextTick()
    expect(clear).toHaveBeenCalledWith(interval.mock.results.at(-1)!.value)
    button().click(); await nextTick()
  } finally { app.unmount(); root.remove(); expect(clear).toHaveBeenCalledWith(interval.mock.results.at(-1)!.value); vi.restoreAllMocks(); vi.useRealTimers() }
})
