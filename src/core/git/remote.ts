import { Git, GitError } from './runner.js'

// 仅保留 Web 主机、项目路径和提交路由。SSH 端口不代表 Web 端口。
export function remoteTemplate(input: string): string | undefined {
  if (/[\s\\\x00-\x1f\x7f]/.test(input)) return
  const scp = /^git@(\[[\da-f:]+\]|[\w.-]+):(.+)$/i.exec(input)
  const raw = scp ? 'ssh://git@' + scp[1] + '/' + scp[2] : input
  if (!/^(https?|ssh):\/\/[^/]/i.test(raw)) return
  let url: URL
  try { url = new URL(raw) } catch { return }
  const base = url.protocol === 'ssh:' ? 'https://' + url.hostname : url.origin
  const path = url.pathname.replace(/\/+$/, '').replace(/\.git$/i, '')
  if (!path || path === '/') return
  if (/\/(?:commit|commits)\/%7Bsha%7D$/i.test(path))
    return base + path.replace(/%7Bsha%7D$/i, '{sha}')
  const host = url.hostname
  const route = /(^|[.-])bitbucket([.-]|$)/.test(host) ? '/commits/'
    : /(^|[.-])(github|gitea|gitee)([.-]|$)/.test(host) || /\/gitea\//i.test(path) ? '/commit/'
    : /(^|[.-])gitlab([.-]|$)/.test(host) || /\/gitlab\//i.test(path) || path.split('/').length > 3
      ? '/-/commit/' : '/commit/'
  return base + path + route + '{sha}'
}

export async function originTemplate(path: string, signal: AbortSignal) {
  try { return remoteTemplate(await new Git(path, signal).text('remote', 'get-url', 'origin')) }
  catch (error) {
    if (error instanceof GitError) return
    throw error
  }
}
