# git-strata

See how many lines from each year survived in your Git history, then click a layer to find the files and commits behind it.

[简体中文](README.zh-CN.md)

With Node.js 22+ and Git, run either command inside a local repository once the package is available on npm.

```sh
npx git-strata
npx git-strata --out strata.html
```

The first command opens a local preview. Press Ctrl+C to stop it. The second writes one interactive HTML file and exits. To run from source, follow [Development](#development).

![Geological Survey Atlas showing the nvm repository from 2010 to 2025](assets/light.png)

## Read the section

The **Geological Survey Atlas** starts in English. Switch to Chinese or the **Darkroom Seismograph** in the toolbar. Both views show the same data.

- **Follow a year.** Time runs left to right. Each band's thickness counts lines attributed to that year at the selected snapshot. Hover for exact counts. Click a band for the top 10 directories and files and the associated commits.
- **Inspect a fault.** A dashed line marks a change when the absolute difference in live lines divided by the previous total exceeds 25%. From 100 to 125 lines there is no fault. From 100 to 126 there is one. A zero starting count has no rate. Click to see both totals, the threshold and intervening commits.
- **Find repeated edits.** Hotspots rank in the top 5% of files by first-parent modifications and have at least five edits. Ties qualify. Creation adds no edit. Detected renames carry the count forward. A pure rename adds no edit.
- **Take it offline.** Open the HTML directly with `file://`. Drill down, switch languages and themes, save another HTML copy or export a 2× PNG of the chart. Empty reports still support HTML export.

![Darkroom Seismograph with a crosshair on the same local nvm report](assets/dark.png)

## How survival is measured

git-strata samples the first-parent timeline at evenly spaced times using UTC committer dates. Several times can resolve to one commit. At each snapshot, `git blame --incremental` attributes surviving lines to their original author year in UTC. Files untouched throughout the interval reuse their previous counts. A changed, renamed or recreated file is analyzed again even if its final contents match.

Comments, blank lines and documentation count. The analysis skips binary files, common lockfiles, `*.min.js`, `*.map` and files under `node_modules/`, `vendor/`, `dist/` and `build/`. A shallow clone shows a warning because earlier history may be missing. Partial clones are rejected to avoid fetching objects.

## CLI

`git-strata [repo-path] [options]`

| Argument | Behavior |
| --- | --- |
| `repo-path` | Working tree to analyze. Defaults to the current directory. |
| `--branch <name>` | Analyze a local branch. Defaults to HEAD. |
| `--slices <N>` | Maximum snapshots, a positive integer. Default 36. Use 1 for the tip only. |
| `--port <port>` | Bind a specific port from 1 to 65535. Otherwise choose a free port. |
| `--no-open` | Print the preview URL without opening a browser. |
| `--out <file.html>` | Write an offline report in an existing directory and skip the server. |
| `--force`, `-f` | Allow `--out` to overwrite an existing file. |
| `--no-cache` | Skip both cache reads and writes. |
| `--json` | Print the report to stdout and exit before HTML generation. |

## Privacy and read-only access

Analysis reads committed history without switching branches, staging changes or uploading data. Local edits are excluded. The preview listens only on `127.0.0.1`. After installation, analysis and viewing work offline.

The tool writes its cache under `os.tmpdir()/git-strata-cache/` and exports to paths you choose. Reports and caches omit source files, full diffs, author email fields and absolute repository and cache paths. **Review before sharing.** Repository and branch names, relative paths, commit IDs and subjects are visible. Subjects may contain sensitive text.

## Development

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

Use `pnpm run dev:web` for the sample UI. Run `pnpm run bench` twice on the same revision and check `cacheHit` to distinguish a fresh analysis from a cached one. The fixture benchmark creates a temporary repository and measures both runs.

## License

[MIT](LICENSE)
