import { remoteTemplate } from '../core/git/remote.js'
import { parseArgs } from 'node:util'

export const help = `Usage: git-strata [path] [options]

Analyze committed Git history. Repository path defaults to the current directory.
By default, serve a local preview and open it in your browser.

Options:
  -h, --help               Show this help and exit.
  -v, --version            Show the package version and exit.
  --branch <name>          Local or remote-tracking branch (default: HEAD).
  --remote-url <url>       Override origin with a repository Web URL or commit
                           template (e.g. https://host/group/repo/-/commit/{sha}).
  --pick-branch            Choose a branch by number in a terminal (TTY only).
                           Cannot be combined with --branch.
  --slices <count>         Positive number of time slices (default: 36).
  --jobs <n>              Positive blame concurrency (default: up to 12 CPUs).
  --no-incremental        Use full blame for accuracy comparisons.
  --include <path>         Limit to a relative file or directory (repeatable).
                           Exclusions apply within the selected paths.
  --exclude <glob>         Exclude relative paths; repeatable (default: none).
  --respect-ignore-revs    Apply committed lists from local blame.ignoreRevsFile
                           configuration (default: disabled).
  --no-cache              Disable cache reads and writes (default: cache enabled).
  --verbose               Show exclusion sampling details on stderr.
  --no-open               Do not open the browser (default: open browser).
  --port <port>           Preview port, 1–65535 (default: a free port).
  --out <file.html>       Export offline HTML instead of serving (default: none).
  --json                  Print only report JSON to stdout and exit before HTML
                           generation (default: disabled; takes priority over --out).
  -f, --force              Overwrite an existing --out file (default: refuse).

Examples:
  git-strata . --pick-branch
  git-strata . --branch main --slices 24
  git-strata /path/to/repo --exclude 'generated/**' --out report.html
  git-strata . --json --no-cache
`

function positive(value: string, flag: string) {
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(+value) || +value < 1)
    throw new Error(`--${flag} 需要正整数`)
  return +value
}

export function args(argv: string[]) {
  const { positionals, values } = parseArgs({
    args: argv, allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
      include: { type: 'string', multiple: true },
      exclude: { type: 'string', multiple: true },
      'respect-ignore-revs': { type: 'boolean' },
      json: { type: 'boolean' },
      jobs: { type: 'string' },
      'no-incremental': { type: 'boolean' },
      slices: { type: 'string', default: '36' },
      'remote-url': { type: 'string' },
      branch: { type: 'string' },
      'pick-branch': { type: 'boolean' },
      'no-cache': { type: 'boolean' },
      verbose: { type: 'boolean' },
      'no-open': { type: 'boolean' },
      port: { type: 'string' },
      out: { type: 'string' },
      force: { type: 'boolean', short: 'f' }
    }
  })
  const informational = values.help || values.version
  if (!informational && values['pick-branch'] && values.branch !== undefined)
    throw new Error('--pick-branch 与 --branch 不能同时使用')
  if (!informational && positionals.length > 1) throw new Error('仅支持一个仓库路径')
  const port = informational || values.port === undefined ? undefined : positive(values.port, 'port')
  if (port && port > 65535) throw new Error('端口超出范围')
  if (!informational && values.force && !values.out) throw new Error('--force 需要与 --out 一起使用')
  const remote = values['remote-url']
  const remoteUrl = remote === undefined ? undefined : remoteTemplate(remote)
  if (!informational && remote !== undefined && !remoteUrl) throw new Error('--remote-url 需要有效的 HTTP(S) 或 SSH 仓库地址')
  return {
    remoteUrl, help: !!values.help, version: !!values.version,
    path: positionals[0] ?? '.', branch: values.branch ?? 'HEAD', pickBranch: !!values['pick-branch'],
    jobs: informational || values.jobs === undefined ? undefined : positive(values.jobs, 'jobs'),
    incremental: !values['no-incremental'],
    slices: informational ? 36 : positive(values.slices, 'slices'),
    include: values.include ?? [], exclude: values.exclude ?? [], respectIgnoreRevs: !!values['respect-ignore-revs'],
    verbose: !!values.verbose, json: values.json, cache: !values['no-cache'], out: values.out, force: !!values.force, port, open: !values['no-open']
  }
}
