import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { expect, test } from 'vitest'
import { serve } from '../../src/server/index.js'
import { withRepo } from '../fixtures/repository.js'

test('只在 IPv4 环回提供当前页面，其他路径不可访问', async () => {
  const { server, url } = await serve('<html>ok</html>')
  try {
    expect(server.address()).toMatchObject({ address: '127.0.0.1' })
    const response = await fetch(url)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(await response.text()).toBe('<html>ok</html>')
    expect((await fetch(url + '.git/config')).status).toBe(404)
    expect((await fetch(url, { method: 'POST' })).status).toBe(404)
  } finally { server.close() }
})

test('实际 CLI --no-open 返回注入报告，Ctrl+C 关闭监听', async () => {
  await withRepo([{ files: { demo: 'text' } }], async path => {
    const child = spawn(process.execPath, ['dist/cli/index.js', path, '--no-open', '--no-cache'])
    const exit = once(child, 'exit')
    try {
      const [data] = await Promise.race([once(child.stdout, 'data'), exit])
      const url = String(data).trim()
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/$/)
      const response = await fetch(url)
      const html = await response.text()
      expect(html).toContain('"totalLines":1')
      expect(html).toContain('"branch":"main"')
      expect(html).not.toContain('>null</script>')
      child.kill('SIGINT')
      expect((await exit)[0]).toBe(0)
    } finally { if (child.exitCode === null) child.kill() }
  })
})
