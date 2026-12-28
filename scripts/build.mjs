import { readFile, chmod } from 'node:fs/promises'
import { build as bundle } from 'esbuild'
import { build } from 'vite'
import { Window } from 'happy-dom'

await build()
const html = await readFile('dist/web/template.html', 'utf8')
const window = new Window({ settings: {
  disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true,
  disableCSSFileLoading: true, disableIframePageLoading: true
} })
const doc = new window.DOMParser().parseFromString(html, 'text/html')
const app = doc.querySelector('script[type="module"]')?.textContent
const slot = doc.querySelectorAll('script#strata-data[type="application/json"]')
if (slot.length !== 1 || slot[0].textContent !== 'null' ||
    !app || !doc.querySelector('style')?.textContent)
  throw new Error('模板必须包含内联应用、样式及唯一的空报告节点')

for (const el of doc.querySelectorAll('*')) {
  for (const name of ['src', 'href', 'xlink:href', 'poster', 'data', 'srcset']) {
    const value = el.getAttribute(name)
    if (value !== null && !/^(?:data:|#)/i.test(value)) throw new Error('模板存在外链：' + value)
  }
  const css = el.localName === 'style' ? el.textContent : el.getAttribute('style')
  if (css && /@import\b|url\(\s*["']?(?!data:|#)[^"'\s]/i.test(css)) throw new Error('样式存在外部依赖')
}
if (/\b(?:fetch|import|XMLHttpRequest|WebSocket)\s*\(/.test(app))
  throw new Error('模板包含运行时网络请求或动态模块加载')
await window.happyDOM.close()
console.log('单文件模板离线校验通过')

await bundle({
  entryPoints: ['src/cli/index.ts'], outfile: 'dist/cli/index.js',
  bundle: true, platform: 'node', target: 'node22', format: 'esm',
  banner: { js: '#!/usr/bin/env node' }
})
await chmod('dist/cli/index.js', 0o755)
