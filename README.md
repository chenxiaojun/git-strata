# git-strata

See how many lines from each year survived in your Git history, then click a layer to find the files and commits behind it.

**[Live Demo · Redis](https://chenxiaojun.github.io/git-strata/)** · [简体中文](README.zh-CN.md)

## Install

Run without a global installation:

```sh
npx git-strata
```

Or install it globally:

```sh
npm install -g git-strata
git-strata
```

Requires Node.js 22+ and Git.

Run the CLI in a local Git repository to open the preview. Press Ctrl+C to stop it.

![Inspect the Redis shift labeled 2011-10, exclude deps/ and highlight C by language](https://raw.githubusercontent.com/chenxiaojun/git-strata/main/assets/demo-jemalloc.gif)

## What grew in Redis between April and October 2011?

The live demo uses Redis's default development branch (`unstable`), pinned to commit [`2c5cf6da`](https://github.com/redis/redis/commit/2c5cf6da318c4f6ba4d9ad4528ce8f401c336ec0), with 36 snapshots spanning March 2009 to December 2026.

The April to October 2011 sampling interval (labeled `2011-10`) shows a net change of **+66,094** lines. The `deps/` directory accounted for **+69,913** lines, mostly from jemalloc and Lua. Excluding `deps/` reveals a net change of **−3,819** lines in the remaining files.

Click the **2011-10** dashed line or select **2011-10** in the shifts list. Inspect the directories in the drawer, then exclude `deps/` to compare.

## Read the chart

The report opens in English with the light theme. Use the toolbar to switch between English and Chinese or light and dark themes.

- Group layers by year, directory or programming language. Time runs left to right. Layer thickness shows surviving lines.
- Hover for counts. Click a layer or dashed shift marker to inspect files and commits.
- Exclude or restore paths to recalculate the chart and totals immediately.
- Export a 2× PNG or share a single HTML file that supports offline interaction and re-export.

## Measurement and limits

- Snapshots follow first-parent history by committer time. Git blame assigns surviving text lines to their author year. Both use UTC. Counts include comments, blank lines and documentation and do not measure code quality.
- A shift marks a net change in surviving lines between adjacent snapshots. It measures neither churn nor the number of refactors.
- Longer intervals can hide fluctuations. Increase `--slices` for shorter intervals.
- Time and data limits on attribution queries can leave the candidate commit list incomplete.
- Formatting, moves between files and shallow history can affect line age. Use `--respect-ignore-revs` to ignore selected revisions.

Large repositories can take time to analyze. One cold Redis run took about 69 seconds on 4 vCPUs with 36 snapshots. See [docs/methodology.md](docs/methodology.md) for the rules, test conditions and limitations.

## Common commands and options

```sh
npx git-strata --out strata.html
npx git-strata --include src --out strata-src.html
npx git-strata --exclude 'deps/**' --slices 72
```

`git-strata [repo-path] [options]`

<details>
<summary>View CLI options</summary>

| Argument | Behavior |
| --- | --- |
| `repo-path` | Working tree to analyze. Defaults to the current directory. |
| `--branch <name>` | Analyze a local or remote-tracking branch. Defaults to HEAD. |
| `--pick-branch` | Choose a branch interactively in a terminal (TTY only). Cannot combine with `--branch`. |
| `--include <path>` | Limit scanning to a relative file or directory. Repeat for multiple paths. Exclusions apply within that scope. |
| `--remote-url <url>` | Override origin with a repository Web URL or commit template such as `https://host/group/repo/-/commit/{sha}`. |
| `--slices <N>` | Maximum snapshots, a positive integer. Default 36. Use 1 for the tip only. |
| `--jobs <n>` | Blame concurrency, a positive integer. Defaults to available CPUs, capped at 12. |
| `--no-incremental` | Use full blame instead of the incremental engine. Combine with `--no-cache` for comparisons. |
| `--port <port>` | Bind a specific port from 1 to 65535. Otherwise choose a free port. |
| `--no-open` | Print the preview URL without opening a browser. |
| `--verbose` | Print exclusion details for the final snapshot and sampled peaks to stderr. |
| `--out <file.html>` | Write an offline report in an existing directory and skip the server. |
| `--force`, `-f` | Allow `--out` to overwrite an existing file. |
| `--exclude <glob>` | Repeat to exclude relative paths. Quote globs to prevent shell expansion (for example `--exclude 'generated/**'`). |
| `--respect-ignore-revs` | Apply the committed revision list referenced by local `blame.ignoreRevsFile` configuration. |
| `--no-cache` | Skip both cache reads and writes. |
| `--json` | Print the report to stdout and exit before HTML generation. |

</details>

## Privacy and sharing

Analysis reads committed history without switching branches, staging changes or uploading data. The preview listens only on `127.0.0.1`. After installation, analysis and viewing work offline.

The cache lives under `os.tmpdir()/git-strata-cache/`. Reports and caches omit source files, full diffs, author email fields and absolute repository and cache paths. Reports may include repository and branch names, relative paths, commit IDs, subjects and a remote URL.

**Recipients can restore excluded paths in ordinary reports and reset the time range to see the full timeline.** In **Export HTML**, choose **Share externally** to permanently remove excluded paths and hide commit titles and the remote URL. Each option is independent. Only path removal is selected by default when exclusions exist. Even a redacted report (Clean HTML) can identify a repository through names, paths and commit IDs. Review it before sharing.

## Documentation and development

[Methodology](docs/methodology.md) covers sampling, shifts, hotspots, attribution, JSON, caching and benchmarks.

Use Git, Node.js 22.12+ and pnpm 9.15.3. Build before the integration and browser tests because they run the bundled CLI.

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
node dist/cli/index.js --no-open
```

Stop the preview with Ctrl+C. Install Chromium once if needed.

```sh
pnpm run test
pnpm exec playwright install chromium
pnpm run test:e2e
pnpm run bench
pnpm run bench --fixture
npm pack --dry-run
```

Use `pnpm run dev:web` for the sample UI.

## License

[MIT](LICENSE)
