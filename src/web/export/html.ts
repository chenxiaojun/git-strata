import { shareHtml, type ShareOptions } from './share'
import type { EmbeddedReport, Preferences } from '../../shared/html'
import type { StrataReport } from '../../shared/schema'

export function bootstrap() {
  const node = document.getElementById('strata-data')!
  const data: EmbeddedReport | null = JSON.parse(node.textContent!)
  node.textContent = 'null'
  const shell = '<!doctype html>\n' + document.documentElement.outerHTML
  return { data, shell }
}

export function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  link.download = filename
  link.href = URL.createObjectURL(blob)
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

export function exportHtml(shell: string, report: StrataReport, preferences: Preferences, options: ShareOptions) {
  const html = shareHtml(shell, report, preferences, options)
  download(new Blob([html], { type: 'text/html;charset=utf-8' }), 'git-strata.html')
}
