import { expect, test, vi } from 'vitest'
import { ChildProcess, spawn } from 'node:child_process'
import { openBrowser } from '../../src/server/index.js'

vi.mock('node:os', () => ({ release: () => '5.15-microsoft-standard-WSL2' }))
vi.mock('node:child_process', async importOriginal => ({ ...await importOriginal<typeof import('node:child_process')>(), spawn: vi.fn() }))

test.skipIf(process.platform !== 'linux').each([0, 1, 2, 'ENOENT'])(
  'WSL2 缺 wslview，Explorer 结果为 %s 时准确提示', result => {
    const viewer = new ChildProcess(), explorer = new ChildProcess()
    const run = vi.mocked(spawn).mockReset().mockReturnValueOnce(viewer).mockReturnValueOnce(explorer)
    const warn = vi.spyOn(console, 'error').mockImplementation(() => {})
    const url = 'http://127.0.0.1:34125/'
    try {
      openBrowser(url)
      expect(run).toHaveBeenCalledTimes(1)
      viewer.emit('error', Object.assign(new Error(), { code: 'ENOENT' }))
      expect(run.mock.calls.map(([command,args]) => [command,args]))
        .toEqual([['wslview',[url]],['explorer.exe',[url]]])
      if (result === 'ENOENT') explorer.emit('error', Object.assign(new Error(), { code: result }))
      else explorer.emit('exit', result)
      if (result === 0 || result === 1) expect(warn).not.toHaveBeenCalled()
      else expect(warn).toHaveBeenCalledWith('无法自动打开浏览器，请手动访问 ' + url)
    } finally { warn.mockRestore() }
  }
)
