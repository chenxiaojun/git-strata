import { mineralToken } from '../chart/palette'
import type { Groups } from '../../shared/dimensions'
import { groupLabel } from '../chart/groups'
import { history, type SelectionReport } from '../chart/view'
import { recentText } from '../chart/diagnosis'
import { rankings } from './summary'
import type { Labels } from '../i18n/en'
import { download } from './html'

function standalone(svg: SVGSVGElement) {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const originals = svg.querySelectorAll('*')
  copy.querySelectorAll('*').forEach((el, i) => {
    const css = getComputedStyle(originals[i])
    for (const prop of ['fill', 'stroke', 'stroke-width', 'font-size', 'font-family', 'color']) {
      // 保留本 SVG 内的纹理引用，避免浏览器将其展开为当前页面的绝对 URL。
      if (el.getAttribute(prop)?.startsWith('url(#')) continue
      el.setAttribute(prop, css.getPropertyValue(prop))
    }
  })
  copy.querySelector('.crosshair')?.remove()
  copy.setAttribute('preserveAspectRatio', 'none')
  return copy
}

export async function exportPng(svg: SVGSVGElement, report: SelectionReport, t: Labels, groups?: Groups) {
  const css = getComputedStyle(svg)
  const width = Math.round(svg.viewBox.baseVal.width)
  const height = Math.round(svg.viewBox.baseVal.height)
  const labels = groups ? groups.keys.map(key => groupLabel(key, t)) : [...report.cohorts].sort((a, b) => a - b).map(String)
  const cell = groups ? Math.min(width - 32, Math.max(110, ...labels.map(s => 42 + s.length * 10))) : 78
  const columns = Math.max(1, Math.floor((width - 32) / cell))
  const rows = Math.ceil(labels.length / columns)
  const { directories, files } = rankings(report, t)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  ctx.font = '13px monospace'
  const details: string[] = []
  function row(parts: string[]) {
    let line = ''
    for (const part of parts) {
      const next = line ? line + '  /  ' + part : part
      if (line && ctx.measureText(next).width > width - 32) {
        details.push(line)
        line = part
      } else line = next
    }
    details.push(line)
  }
  row([t.scope + ' ' + (report.analysis.include.join(', ') || t.allScope), history(report), recentText(report.diagnosis, t)])
  row([t.topDirectories, directories])
  row([t.windowTop, ...(files.length ? files : [t.none])])
  const top = 72 + details.length * 18
  const footer = 36 + rows * 22
  // 常规海报沿用画布逻辑尺寸，长图例额外换行，保留足够的剖面空间。
  const posterHeight = Math.max(height, top + 200 + footer)
  const graphHeight = posterHeight - top - footer
  const copy = standalone(svg)
  // 只压缩剖面高度，刻度文字围绕各自的基线反向缩放。
  for (const label of copy.querySelectorAll('text')) {
    if (label.classList.contains('year-label')) continue
    const y = Number(label.getAttribute('y'))
    label.setAttribute('transform', `translate(0 ${y}) scale(1 ${height / graphHeight}) translate(0 ${-y})`)
  }
  copy.setAttribute('width', String(width * 2))
  copy.setAttribute('height', String(graphHeight * 2))
  const source = new Blob([new XMLSerializer().serializeToString(copy)], { type: 'image/svg+xml' })
  const image = new Image()
  image.src = URL.createObjectURL(source)
  try {
    await image.decode()
    canvas.width = width * 2
    canvas.height = posterHeight * 2
    ctx.scale(2, 2)
    ctx.fillStyle = css.getPropertyValue('--paper')
    ctx.fillRect(0, 0, width, posterHeight)
    ctx.drawImage(image, 0, top, width, graphHeight)
    ctx.fillStyle = css.getPropertyValue('--ink')
    ctx.font = 'bold 22px Georgia, serif'
    ctx.fillText(report.repository.name + ' · ' + report.repository.branch, 16, 32, width - 32)
    ctx.font = '13px monospace'
    const meta = [t.section, t.lines + ' ' + report.summary.totalLines.toLocaleString(t.locale),
      t.commits + ' ' + report.summary.commitCount.toLocaleString(t.locale), svg.dataset.mode ?? t.lineCount]
    if (report.analysis.ignoreRevs.count > 0) meta.push(t.ignored(report.analysis.ignoreRevs.count))
    ctx.fillText(meta.join('  /  '), 16, 57, width - 32)
    details.forEach((line, i) => ctx.fillText(line, 16, 75 + 18 * i, width - 32))
    ctx.fillText(groups ? t.group[groups.dimension] : t.cohorts, 16, posterHeight - footer + 12)
    labels.forEach((label, i) => {
      const x = 16 + (i % columns) * cell
      const y = posterHeight - footer + 34 + Math.floor(i / columns) * 22
      ctx.fillStyle = css.getPropertyValue(mineralToken(i, groups?.keys[i] === ''))
      ctx.fillRect(x, y - 10, 20, 11)
      ctx.fillStyle = css.getPropertyValue('--ink')
      ctx.fillText(label, x + 26, y, cell - 32)
    })
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(data => data ? resolve(data) : reject(new Error('PNG 编码失败')), 'image/png'))
    download(blob, 'git-strata.png')
  } finally { URL.revokeObjectURL(image.src) }
}
