import { parseArgs } from 'node:util'

function positive(value: string, flag: string) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value) || +value < 1)
    throw new Error(`--${flag} 需要正整数`)
  return +value
}

export function args(argv: string[]) {
  const { positionals, values } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      exclude: { type: 'string', multiple: true },
      'respect-ignore-revs': { type: 'boolean' },
      json: { type: 'boolean' },
      slices: { type: 'string', default: '36' },
      branch: { type: 'string', default: 'HEAD' },
      'no-cache': { type: 'boolean' },
      'no-open': { type: 'boolean' },
      port: { type: 'string' },
      out: { type: 'string' },
      force: { type: 'boolean', short: 'f' }
    }
  })
  if (positionals.length > 1) throw new Error('仅支持一个仓库路径')
  const port = values.port === undefined ? undefined : positive(values.port, 'port')
  if (port && port > 65535) throw new Error('端口超出范围')
  if (values.force && !values.out) throw new Error('--force 需要与 --out 一起使用')
  return {
    path: positionals[0] ?? '.', branch: values.branch, slices: positive(values.slices, 'slices'),
    exclude: values.exclude ?? [], respectIgnoreRevs: !!values['respect-ignore-revs'],
    json: values.json, cache: !values['no-cache'], out: values.out, force: !!values.force, port, open: !values['no-open']
  }
}
