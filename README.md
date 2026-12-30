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
- **Inspect a fault.** Click a dashed marker for the before/after totals, effective days, protected base, thresholds and source coverage. Adjacent changes in the same direction within 14 days share a marker; their individual intervals remain navigable. See the compound rule below.
- **Find repeated edits.** Hotspots rank in the top 5% of files by first-parent modifications and have at least five edits. Ties qualify. Creation adds no edit. Detected renames carry the count forward. A pure rename adds no edit.
- **Take it offline.** Open the HTML directly with `file://`. Drill down, switch languages and themes, save another HTML copy or export a 2× PNG of the chart. Empty reports still support HTML export.

![Darkroom Seismograph with a crosshair on the same local nvm report](assets/dark.png)

## How survival is measured

git-strata samples the first-parent timeline at evenly spaced times using UTC committer dates. Several times can resolve to one commit. At each snapshot, `git blame --incremental` attributes surviving lines to their original author year in UTC. Files untouched throughout the interval reuse their previous counts. A changed, renamed or recreated file is analyzed again even if its final contents match.

Comments, blank lines and documentation count. The analysis skips binary files, common lockfiles, `.cache/` and `.helm/**/cache/` directories at any depth, `*.min.js`, `*.map` and files under `node_modules/`, `vendor/`, `dist/` and `build/`. A shallow clone shows a warning because earlier history may be missing. Partial clones are rejected to avoid fetching objects.

## Faults, noise and source coverage

For each interval, days = max(1, effective UTC days), protected base = max(previous live lines, 2,000). The rate threshold transitions linearly from 30% at base 2,000 to 15% at base 10,000, then stays at 15%. The net-line floor is max(500, ceil(min(base, 10,000) × 0.15)). Above that floor and with a nonzero previous total, a fault requires either a strictly greater monthly rate or at least 1,800 changed lines per 30 days. Independently, at least 20,000 net changed lines and 50% of the protected base indicate bulk import/removal, including a zero starting total. These are net survival changes, not churn counts or a black-box score.

Long sampling windows dilute changes: a 2,000-line net refactor over a year may miss both monthly thresholds. Equal-size rewrites can have zero net change. Increase `--slices` to inspect shorter windows; a missing marker does not prove that no refactor occurred.

Default-filtered cache evidence retains sampled peaks and repeated-content / equal-byte-size groups, even after the final snapshot deletes those files. Equal sizes alone do not prove equal content. An unchanged-line-count refresh or deletion does not trigger a cache-growth investigation. Excluded line counts are observed lower bounds if reading reaches its budget; original baseline exclusions only count files.

Source investigation compares mainline triggers against their first parent. Non-merge candidates include commits newly reachable in the interval, including older side-branch commits through nested merges; candidate dates are not a cutoff. Other-parent comparisons provide context and are not added to the net change. Queries are bounded: 20 trigger paths, 50 mainline triggers, 2,000 candidates, 5 seconds / 20 MiB per interval and 20 seconds / 64 MiB in total. Large windows may narrow to selected paths. Top 5 ranks additions plus deletions; it is not an exhaustive list.

Coverage states are explicit: `complete` means investigation finished (possibly with no candidates); `partial` means limited coverage with retained candidates; `timeout` means time ran out; `skipped` means the investigation was not started because its budget was exhausted; `invalidated` means interactive exclusions changed the path scope and a CLI rerun is required. Missing records mean the interval was not analyzed. Partial, timed-out and skipped results show readable limits and enumerated/processed commit counts; their candidates may be incomplete.

`--respect-ignore-revs` reads only local repository configuration without includes, and reads its referenced ordinary files from the selected committed tree. It never reads an uncommitted worktree list or global configuration. Lists require full commit IDs. The default leaves revision ignoring disabled.

## JSON v2 and cache compatibility

Version 0.2.0 (2026-12-30) uses JSON schema v2 and cache versions 2.

`--json` emits `schemaVersion: 2`. Consumers of v1 must migrate: `paths`, `states` and per-path `events` encode recoverable history; `intervals` reference the `commits` dictionary; `excluded`, `noise`, `attribution`, `faultGroups` and `analysis` expose filtering, coverage and compound policy. Fault records include effective days, protected base, monthly rate/velocity and reasons. Snapshot drilldowns remain available. Do not interpret dictionary indices as commit IDs or a partial source list as complete.

Cache schema, algorithm and filter versions are now 2. Version 1 caches are automatically ignored and recomputed, with no manual cleanup needed. Exclusion and ignore-revision options participate in the cache key. A cache hit reuses the report and performs no fresh source investigation.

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
| `--exclude <glob>` | Repeat to exclude relative paths; quote globs to prevent shell expansion (for example `--exclude 'generated/**'`). |
| `--respect-ignore-revs` | Apply the committed revision list referenced by local `blame.ignoreRevsFile` configuration. |
| `--no-cache` | Skip both cache reads and writes. |
| `--json` | Print the report to stdout and exit before HTML generation. |

## Privacy and read-only access

Analysis reads committed history without switching branches, staging changes or uploading data. Local edits are excluded. The preview listens only on `127.0.0.1`. After installation, analysis and viewing work offline.

The tool writes its cache under `os.tmpdir()/git-strata-cache/` and exports to paths you choose. Reports and caches omit source files, full diffs, author email fields and absolute repository and cache paths. **Review before sharing.** Repository and branch names, relative paths, commit IDs and subjects are visible. Subjects may contain sensitive text. Exported HTML retains the recoverable original report, even when the current view excludes paths; view exclusions are not redaction. Do not publicly share reports containing sensitive paths.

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

The browser performance test uses a deterministic 10,000-path × 36-snapshot report, three warmups and at least 30 samples per interaction; it records parse/first-ready time and file/directory exclusion, restoration and second-export p50/p95/max with device and Chromium version. The p95 target is <200 ms, recorded without a flaky hard assertion. Synthetic and current git-strata small-repository results do not replace an authorized real large-repository benchmark; that baseline remains outstanding.

Measured on this synthetic fixture with a Ryzen 7 PRO 4750U / 4 logical CPUs / 15.62 GiB / WSL2 / Chromium 159.0.8154.58, using 30 samples per interaction after three warmups: file exclusion p95 was 836.3 ms and directory exclusion p95 was 800.3 ms, both exceeding the 200 ms target. Restoration p95 was 32.0 ms and second HTML export p95 was 77.4 ms. Real large-repository benchmarking remains unverified; incremental projection optimization will be evaluated next.

README images currently use relative `assets/light.png` and `assets/dark.png` paths. npm rendering depends on repository URL rewriting; before release, verify the package page. If images fail, the minimal change is to use absolute raw image URLs derived from the existing `package.json` repository and the release commit. No unverified external image URL is supplied here.

## License

[MIT](LICENSE)
