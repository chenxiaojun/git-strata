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
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open'
  const child = spawn(command, [url], { stdio: 'ignore', detached: true })
  const warn = () => console.error('无法自动打开浏览器，请手动访问 ' + url)
  child.once('error', warn)
  child.once('exit', code => { if (code) warn() })
  child.unref()
}
