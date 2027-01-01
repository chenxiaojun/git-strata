# git-strata

See how many lines from each year survived in your Git history, then click a layer to find the files and commits behind it.

**[Live Demo · Redis](https://chenxiaojun.github.io/git-strata/)** · [简体中文](README.zh-CN.md)

Run this in a local repository with Node.js 22+ and Git. Press Ctrl+C to stop the preview.

```sh
npx git-strata
```

![Inspect the October 2011 Redis shift, exclude deps/ and highlight C by language](https://raw.githubusercontent.com/chenxiaojun/git-strata/main/assets/demo-jemalloc.gif)

In the Redis demo, click the **2011-10** dashed line on the chart or expand the shifts list and select **2011-10**. The shift covers a sampling interval that can include multiple commits. Inspect `deps/jemalloc` in the drawer. Excluding `deps/` changes the net count from **+66,094** to **−3,819** lines.

Save an offline report for the whole repository or just its `src/` directory. To run from source, see [Development](#development).

```sh
npx git-strata --out strata.html
npx git-strata --include src --out strata-src.html
```

## Read the section

The **Geological Survey Atlas** starts in English. Switch to Chinese or the **Darkroom Seismograph** in the toolbar. Both views show the same data.

- **Follow a year.** Time runs left to right. Each band's thickness counts lines attributed to that year at the selected snapshot. Hover for exact counts. Click a band for the top 10 directories and files and the associated commits.
- **Change dimensions.** Switch between year, directory and language layers. A single directory root (for example `--include src`) expands one level deeper; click a group to inspect its files. PNG export follows the current view.
- **Share findings.** The Markdown history summary lists the number of exclusion rules and omits their paths. It uses the same date range, surviving lines, commit count, directory shares and five most changed files as the report and PNG. On narrow screens, open **Share report** for copy and export actions.
- **Inspect a fault.** Click a dashed marker for the before/after totals, effective days, protected base, thresholds and source coverage. Adjacent changes in the same direction within 14 days share a marker; their individual intervals remain navigable. See the compound rule below. The drawer shows linked commits and counts hidden merges. Open a remote commit via its ↗ link or copy its `git show` command.
- **Find repeated edits.** Hotspots rank in the top 5% of files by first-parent modifications and have at least five edits. Ties qualify. Creation adds no edit. Detected renames carry the count forward. A pure rename adds no edit.
- **Take it offline.** Open the HTML directly with `file://`. Drill down, switch languages and themes, save another HTML copy or export a 2× PNG of the chart. Empty reports still support HTML export.

## Themes

![Geological Survey Atlas showing the nvm repository from 2010 to 2025](https://raw.githubusercontent.com/chenxiaojun/git-strata/main/assets/light.png)

![Darkroom Seismograph with a crosshair on the same local nvm report](https://raw.githubusercontent.com/chenxiaojun/git-strata/main/assets/dark.png)

## How survival is measured

git-strata samples the first-parent timeline at evenly spaced times using UTC committer dates. Several times can resolve to one commit. At each snapshot, `git blame --incremental` attributes surviving lines to their original author year in UTC. Files untouched throughout the interval reuse their previous counts. A changed, renamed or recreated file is analyzed again even if its final contents match.

The header counts distinct first-parent commits touching visible paths, including the starting commit and subsequent intervals. Directory shares use surviving lines at the final snapshot. The five most changed files in the selected range are listed separately from full-history hotspots.

The incremental engine uses `prevSha..currSha` and a 4-byte-per-line origin index. Boundaries other than `prevSha` automatically fall back to segmented `-L` or full blame to match full results. Buffer-batch streaming reduces parsing overhead; blame and source-attribution `diff-tree` queries use bounded concurrency.

The recorded Redis end-to-end benchmark went from **379.20s to 68.86s (5.51× faster)**. To reproduce the workload, use `redis` at commit `2c5cf6da` on 4 vCPUs with 36 snapshots (`--slices 36 --no-cache`). Timings vary with hardware and repository history.

Comments, blank lines and documentation count. The analysis skips binary files, common lockfiles, `.cache/` and `.helm/**/cache/` directories at any depth, `*.min.js`, `*.map` and files under `node_modules/`, `vendor/`, `dist/` and `build/`. A shallow clone shows a warning because earlier history may be missing. Partial clones are rejected to avoid fetching objects.

## Faults, noise and source coverage

For each interval, days = max(1, effective UTC days), protected base = max(previous live lines, 2,000). The rate threshold transitions linearly from 30% at base 2,000 to 15% at base 10,000, then stays at 15%. The net-line floor is max(500, ceil(min(base, 10,000) × 0.15)). Above that floor and with a nonzero previous total, a fault requires either a strictly greater monthly rate or at least 1,800 changed lines per 30 days. Independently, at least 20,000 net changed lines and 50% of the protected base indicate bulk import/removal, including a zero starting total. These are net survival changes, not churn counts or a black-box score.

Long sampling windows dilute changes: a 2,000-line net refactor over a year may miss both monthly thresholds. Equal-size rewrites can have zero net change. Increase `--slices` to inspect shorter windows; a missing marker does not prove that no refactor occurred.

Default-filtered cache evidence retains sampled peaks and repeated-content / equal-byte-size groups, even after the final snapshot deletes those files. Equal sizes alone do not prove equal content. An unchanged-line-count refresh or deletion does not trigger a cache-growth investigation. Excluded line counts are observed lower bounds if reading reaches its budget; original baseline exclusions only count files.

Source investigation compares mainline triggers against their first parent. Non-merge candidates include commits newly reachable in the interval, including older side-branch commits through nested merges; candidate dates are not a cutoff. Other-parent comparisons provide context and are not added to the net change. Queries are bounded: 20 trigger paths, 50 mainline triggers, 2,000 candidates, 5 seconds / 20 MiB per interval and 20 seconds / 64 MiB in total. Large windows may narrow to selected paths. Top 5 ranks additions plus deletions; it is not an exhaustive list.

Coverage states are explicit: `complete` means investigation finished (possibly with no candidates); `partial` means limited coverage with retained candidates; `timeout` means time ran out; `skipped` means the investigation was not started because its budget was exhausted; `invalidated` means interactive exclusions changed the path scope and a CLI rerun is required. Missing records mean the interval was not analyzed. Partial, timed-out and skipped results show readable limits and enumerated/processed commit counts; their candidates may be incomplete.

`--respect-ignore-revs` reads only local repository configuration without includes, and reads its referenced ordinary files from the selected committed tree. It never reads an uncommitted worktree list or global configuration. Lists require full commit IDs. The default leaves revision ignoring disabled.

## JSON v3 and cache compatibility

JSON reports use `schemaVersion: 3`. A shared `commits` pool holds commit metadata; snapshot drilldowns, origins, intervals, touches and modification records reference its indices. `paths`, `states` and per-path `events` encode recoverable history. Consumers of older schemas must migrate; dictionary indices are not commit IDs and partial attribution is not a complete source list.

The cache uses schema v3, algorithm v4 and filter v4. Older caches are automatically ignored and recomputed. Include/exclude scopes and ignore-revision options participate in the cache key. A cache hit reuses the report without a fresh source investigation.

## CLI

`git-strata [repo-path] [options]`

| Argument | Behavior |
| --- | --- |
| `repo-path` | Working tree to analyze. Defaults to the current directory. |
| `--branch <name>` | Analyze a local or remote-tracking branch. Defaults to HEAD. |
| `--pick-branch` | Choose a branch interactively in a terminal (TTY only); cannot combine with `--branch`. |
| `--include <path>` | Limit scanning to a relative file or directory; repeat for multiple paths. Exclusions apply within that scope. |
| `--remote-url <url>` | Override origin with a repository Web URL or commit template such as `https://host/group/repo/-/commit/{sha}`. |
| `--slices <N>` | Maximum snapshots, a positive integer. Default 36. Use 1 for the tip only. |
| `--jobs <n>` | Blame concurrency, a positive integer. Defaults to available CPUs, capped at 12. |
| `--no-incremental` | Use full blame instead of the incremental engine; combine with `--no-cache` for comparisons. |
| `--port <port>` | Bind a specific port from 1 to 65535. Otherwise choose a free port. |
| `--no-open` | Print the preview URL without opening a browser. |
| `--verbose` | Print exclusion details for the final snapshot and sampled peaks to stderr. |
| `--out <file.html>` | Write an offline report in an existing directory and skip the server. |
| `--force`, `-f` | Allow `--out` to overwrite an existing file. |
| `--exclude <glob>` | Repeat to exclude relative paths; quote globs to prevent shell expansion (for example `--exclude 'generated/**'`). |
| `--respect-ignore-revs` | Apply the committed revision list referenced by local `blame.ignoreRevsFile` configuration. |
| `--no-cache` | Skip both cache reads and writes. |
| `--json` | Print the report to stdout and exit before HTML generation. |

## Privacy and read-only access

Analysis reads committed history without switching branches, staging changes or uploading data. Local edits are excluded. The preview listens only on `127.0.0.1`. After installation, analysis and viewing work offline.

The tool writes its cache under `os.tmpdir()/git-strata-cache/` and exports to paths you choose. Reports and caches omit source files, full diffs, author email fields and absolute repository and cache paths. **Review before sharing.** Repository and branch names, relative paths, commit IDs, subjects and a remote commit URL may be present.

View exclusions remain recoverable in ordinary reports. In **Export HTML**, choose **Share externally** to remove excluded paths permanently and hide commit titles and the remote URL. You can select each option independently. Only path removal is selected by default when exclusions exist. The time range filters the view and recipients can reset it to see the full timeline. Review retained names, paths and commit IDs before sharing.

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

Use `pnpm run dev:web` for the sample UI. Run `pnpm run bench` twice on the same revision and check `cacheHit` to distinguish a fresh analysis from a cached one. The fixture benchmark creates a deterministic temporary repository with 1,001 mainline commits and 1,000 paths (one commit per UTC day), and measures cold/warm runs; add `--no-cache` for a fresh-only measurement. Build first: benchmark output includes phase times, event counts, exclusion statistics, source coverage, JSON / injected HTML bytes and drilldown / commit size shares. `analysisMs` includes exclusion and attribution time. Linux RSS sampling may miss short-lived Git subprocesses.

The browser performance tests use a deterministic 10,000-path × 36-snapshot report in year, directory and language views. After three warmups, they record at least 30 samples per interaction, device/Chromium details and p50/p95/max. Exclusion and restoration P95 must stay below 200 ms; parsing, first readiness and HTML export are measured separately. This synthetic browser gate and the Redis CLI measurement above cover different workloads.

## License

[MIT](LICENSE)
