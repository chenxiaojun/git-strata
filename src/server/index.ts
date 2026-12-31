import { release } from 'node:os'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'

export async function serve(html: string, port = 0) {
  const host = '127.0.0.1'
  const server = createServer((req, res) => {
    if (req.headers.host !== new URL(url).host || req.url !== '/' || !['GET', 'HEAD'].includes(req.method!)) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY'
    })
    res.end(html)
  })
  server.listen(port, host)
  await once(server, 'listening').catch(error => {
    if (error.code === 'EADDRINUSE') throw new Error(`端口 ${port} 已被占用，请更换 --port 或省略该参数`)
    throw error
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('无法获取本地服务端口')
  const url = `http://${host}:${address.port}/`
  return { server, url }
}

export function openBrowser(url: string) {
  const wsl = process.platform === 'linux' && /microsoft/i.test(release())
  const commands = process.platform === 'darwin' ? ['open'] : process.platform === 'win32' ? ['explorer.exe']
    : wsl ? ['wslview', 'explorer.exe'] : ['xdg-open']
  function launch() {
    const command = commands.shift()
    if (!command) return console.error('无法自动打开浏览器，请手动访问 ' + url)
    const child = spawn(command, [url], { stdio: 'ignore', detached: true })
    child.once('error', launch)
    child.once('exit', code => {
      // WSL 下 Explorer 成功转交 URL 后也可能返回 1。
      if (code === 0 || (wsl && command === 'explorer.exe' && code === 1)) return
      launch()
    })
    child.unref()
  }
  launch()
}
