export function progress(slice: number, slices: number, done: number, files: number) {
  if (!process.stderr.isTTY) return
  const filled = Math.floor(24 * (slice - 1 + (files ? done / files : 1)) / slices)
  process.stderr.write(`\r[${'='.repeat(filled).padEnd(24)}] 切片 ${slice}/${slices}  文件 ${done}/${files}    `)
}
