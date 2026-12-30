import { run, fail } from './run.js'
import { render, saveHtml } from '../server/template.js'
import { openBrowser, serve } from '../server/index.js'

async function main() {
  const result = await run(process.argv.slice(2))
  if (!result) return
  const { report, options } = result
  if (options.json) return console.log(JSON.stringify(report))
  const html = await render(report)
  if (options.out !== undefined) {
    await saveHtml(options.out, html, options.force)
    console.log('已导出 ' + options.out)
    return
  }
  const { server, url } = await serve(html, options.port)
  console.log(url)
  process.once('SIGINT', () => {
    server.close()
    server.closeAllConnections?.()
  })
  if (options.open) openBrowser(url)
}

main().catch(fail)
