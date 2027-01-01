# How git-strata measures surviving lines

## Sampling and line attribution

git-strata samples the first-parent timeline at evenly spaced times using UTC committer dates. Several times can resolve to one commit. At each snapshot, `git blame --incremental` attributes surviving lines to their original author year in UTC. Files untouched throughout the interval reuse their previous counts. A changed, renamed or recreated file is analyzed again even if its final contents match.

Effective time is the running maximum of UTC committer timestamps along the first-parent chain. This keeps the timeline monotonic when a later commit has an earlier timestamp. With more than one requested snapshot, sampling includes the first and last commits. With `--slices 1`, it uses only the tip.

The incremental engine uses `prevSha..currSha` and a 4-byte-per-line origin index. Boundaries other than `prevSha` automatically fall back to segmented `-L` or full blame to match full results. Buffer-batch streaming reduces parsing overhead. Blame and source-attribution `diff-tree` queries use bounded concurrency.

Formatting can change which commit receives credit for a line. Moving code between files can also reset its apparent age. Surviving line counts do not measure quality.

`--respect-ignore-revs` reads only local repository configuration without includes, and reads its referenced ordinary files from the selected committed tree. It never reads an uncommitted worktree list or global configuration. Lists require full commit IDs. The default leaves revision ignoring disabled.

## Filters and cache directories in the repository

Comments, blank lines and documentation count. The analysis skips binary files, common lockfiles, `.cache/` and `.helm/**/cache/` directories at any depth, `*.min.js`, `*.map` and files under `node_modules/`, `vendor/`, `dist/` and `build/`. A shallow clone shows a warning because earlier history may be missing. Partial clones are rejected to avoid fetching objects.

Default-filtered cache evidence retains sampled peaks and repeated-content / equal-byte-size groups, even after the final snapshot deletes those files. Equal sizes alone do not prove equal content. An unchanged-line-count refresh or deletion does not trigger a cache-growth investigation. Excluded line counts are observed lower bounds if reading reaches its budget. Original baseline exclusions only count files.

## Reading the chart

The header counts distinct first-parent commits touching visible paths, including the starting commit and subsequent intervals. Directory shares use surviving lines at the final snapshot. The five most changed files in the selected range are listed separately from full-history hotspots.

### Directory, language and Other

Directory layers use the first path component. Files at the repository root form a separate group. If all snapshots together contain just one top-level directory and no root files, the chart groups paths one level deeper. Language groups use file names and extensions.

For each dimension, rank eligible groups by their highest surviving line count across snapshots, breaking ties by ascending group key. Keep up to eight named layers for the whole timeline. At each snapshot, **Other** sums the remaining groups. Unrecognized languages always go into Other, even if fewer than eight languages qualify. Unknown suffixes can appear in the breakdown of Other but cannot become named layers. The breakdown shows up to three leading members by line count.

### Hotspots

Rank files by first-parent modifications over the full history, retaining records for deleted files. Creation and deletion add no edits. A detected rename carries the count forward and adds one edit only if the content changes.

For `N` ranked files, the cutoff is the edit count at rank `ceil(N × 0.05)`, starting at rank 1. A file qualifies if it meets that cutoff **and** has at least five edits. All ties qualify, so more than 5% can appear.

### Drilldown and sharing

Click a year band for the top ten directories and files and related commits. The shift drawer shows before and after counts, thresholds and source coverage. It counts hidden merges. Use ↗ to open a remote commit or copy the `git show` command.

The Markdown summary reports the exclusion rule count and omits the excluded paths. It shares the report and PNG's date range, surviving lines, commit count, directory shares and five most changed files. On narrow screens, open **Share report** for copy and export actions. Empty reports still support HTML export.

## Shift detection

For each pair of consecutive snapshots, let `before` and `after` be the surviving line totals. The sign of `delta` gives the direction. The tests use its magnitude.

```text
delta     = after - before
amount    = abs(delta)
days      = max(1, (endEffectiveTime - startEffectiveTime) / 86400)
base      = max(before, 2000)
floor     = max(500, ceil(min(base, 10000) × 0.15))
threshold = 0.30 - 0.15 × min(1, (base - 2000) / 8000)
lines30   = amount × 30 / days
rate30    = lines30 / base
```

Effective timestamps are in seconds. The protected base limits the impact of small starting totals. The monthly rate threshold falls linearly from 30% at 2,000 lines to 15% at 10,000 and stays at 15% thereafter.

1. **Bulk import or removal.** Test this first. A change of at least 20,000 lines and at least 50% of the protected base qualifies regardless of duration, even when `before` is zero.
2. **Other shifts.** Require a nonzero starting total and `amount >= floor`. Then either `rate30 > threshold` or `lines30 >= 1800` qualifies. Both reasons can apply.

Consecutive qualifying intervals in the same direction share a marker if their end times fall within 14 days of the first interval's end. A bulk change takes precedence as the representative. Within the same kind, the largest absolute delta wins, with the earlier interval winning ties. Each interval remains accessible separately.

These tests measure net change in surviving lines. A rewrite that replaces as many lines as it removes can have zero net change. A 2,000-line net change over a year may miss both monthly thresholds. Increase `--slices` to inspect shorter windows. An unmarked interval can still contain a refactor.

## Source attribution

Source investigation compares mainline triggers against their first parent. Non-merge candidates include commits newly reachable in the interval, including older side-branch commits through nested merges. Candidate dates are not a cutoff. Other-parent comparisons provide context and are not added to the net change.

| Scope | Query limits |
| --- | --- |
| Per interval | 20 trigger paths, 50 mainline triggers, 2,000 candidates |
| Per interval | 5 seconds and 20 MiB |
| All intervals combined | 20 seconds and 64 MiB |

Large windows may narrow to selected paths. The top five candidates are ranked by additions plus deletions. Even a completed investigation displays only a shortlist.

### Source coverage

| Status | Meaning |
| --- | --- |
| `complete` | Investigation finished, possibly with no candidates. |
| `partial` | Only part of the interval was investigated. Candidates found so far are retained. |
| `timeout` | The time budget ran out. |
| `skipped` | The budget was exhausted before investigation started. |
| `invalidated` | Interactive exclusions changed the path scope. Rerun the CLI with that scope to update attribution. |

A missing record means the interval was never analyzed. Partial, timed-out and skipped results show the limiting condition and the numbers of commits enumerated and processed. Their candidate lists may be incomplete.

## JSON schema

JSON reports use `schemaVersion: 3`. A shared `commits` pool holds commit metadata. Snapshot drilldowns, origins, intervals, touches and modification records reference its indices. `paths`, `states` and per-path `events` encode recoverable history. Consumers of older schemas must migrate. Resolve dictionary indices through the pool to obtain commit IDs.

Interval `i` runs from snapshot `i` to snapshot `i + 1`. Its commit indices cover the first-parent range `(from, to]`. The report stores shifts in `faults`, marker membership in `faultGroups` and thresholds in `analysis.policy`. Check `attribution` coverage before interpreting candidate lists.

## Report cache

The cache uses **schema v3, algorithm v4 and filter v4**. Reports live under `os.tmpdir()/git-strata-cache/<repoHash>/<resolvedSha>/<requestedSlices>/`. The file name includes the schema version and a digest of exclusions, ignored revisions and includes.

Writes use a temporary file followed by an atomic rename. Reads validate metadata including the shallow boundary, the report checksum, schema and head SHA. Older or incompatible entries are ignored and recomputed. A hit reuses the stored report and its source investigation. Use `--no-cache` to bypass both reads and writes.

## Demo Baseline & Reproducibility

The [live demo](https://chenxiaojun.github.io/git-strata/) uses [Redis](https://github.com/redis/redis) at commit `2c5cf6da318c4f6ba4d9ad4528ce8f401c336ec0` (committed at `2026-12-30T11:47:26Z`) on `unstable`, the official default development branch. To reproduce the sampling interval, verify the full commit SHA before running the analysis. The branch tip can move and shift the sample dates.

The report uses first-parent history and UTC timestamps. The JSON embedded in `site/index.html` records `schemaVersion: 3`, `slices: 36`, `include: []`, `exclude: []` and `ignoreRevs.requested: false` (equivalent to `respectIgnoreRevs: false`). Only the default filters applied during generation. The CLI included `deps/`.

The interval spans multiple commits. The chart labels it by its ending month, `2011-10`.

| Snapshot (UTC) | Commit | Surviving lines |
| --- | --- | ---: |
| 2011-04-01 | `f304f22b22b2d3a09b9ab533f4cdcf4632858861` | 46,797 |
| 2011-10-05 | `623131d40895316970ccc36f35c0f56c1c23d55b` | 112,891 |

The overall net change was **+66,094** lines. Of the **+69,913** lines under `deps/`, `deps/jemalloc` contributed **+40,446** and `deps/lua` contributed **+28,459**. Exclude `deps/**` interactively in the browser to see the net change of **−3,819** lines in the remaining files.

The SHA-256 of `site/index.html` is `48a5ca49dbff1e9181823eccfeacf833a95179431e78f3dcb77bc259a7644c3b`. The project version was `0.4.2` when commit `a0cead4d` added the report. The HTML does not record the exact generation time, the git-strata version that generated it, or the full CLI invocation (including `--no-cache` and `--jobs`).

The [Redis CLI benchmark](#redis-cli) used the same Redis commit and snapshot count. Its recorded command describes the performance test. We cannot confirm whether the demo used the same command.

## Benchmarks

### Redis CLI

The recorded end-to-end comparison was **379.20s → 68.86s (5.51×)** on 4 vCPUs with Redis at `2c5cf6da` and 36 snapshots. The workload used `--slices 36 --no-cache`. This bypasses the report cache without clearing operating system caches. Timings depend on hardware and repository history.

### Local measurements

Build first with `pnpm run build`.

```sh
pnpm run bench
pnpm run bench --fixture
pnpm run bench --fixture --no-cache
```

Run `pnpm run bench` twice on the same revision and inspect `cacheHit`. An existing cache can make even the first run a hit. The deterministic fixture creates a temporary repository with 1,001 mainline commits, one per UTC day, and 1,000 paths. It measures cold and warm runs unless `--no-cache` requests a fresh run only.

The benchmark reports phase times, event counts, exclusion statistics, source coverage, JSON and injected HTML bytes, and the shares of JSON occupied by drilldowns and commits. `analysisMs` already includes exclusion and attribution time. A cache hit reports zero for skipped analysis phases.

`nodePeakMiB` measures the Node process alone. On Linux, `sampledNodeAndGitPeakMiB` samples Node and direct child processes at 10 ms intervals during the run. Short-lived Git processes can fall between samples. Treat the sampled peak as a lower bound. This combined metric is unavailable on other platforms.

### Browser rendering and interaction

The browser performance tests use a deterministic 10,000-path × 36-snapshot report in year, directory and language views. After three warmups, they record at least 30 samples per interaction, device/Chromium details and p50/p95/max. Exclusion and restoration P95 must stay below 200 ms. Parsing, first readiness and HTML export are measured separately. This synthetic browser gate and the Redis CLI measurement above cover different workloads.
