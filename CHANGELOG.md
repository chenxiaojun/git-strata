# Changelog

## v0.4.2 — 2026-12-31

- Hover or focus a legend button to highlight a layer. Click to inspect its last nonempty snapshot in the selection. / 悬停或聚焦图例按钮可高亮对应图层，点击查看选区内该层最后有数据的切片。
- Show the share of surviving lines authored in the last 365 days across the page, PNG, Markdown and shared HTML. Flag shorter ranges. / 页面、PNG、Markdown 与分享 HTML 统一显示末片中近 365 天写入的存活行占比，选区不足一年时注明跨度。
- Show the five most changed files in the selection with their last modification dates. Switch to full history for threshold-based hotspots. / 热点区默认显示选区修改次数前五的文件及最近修改日期，可切回按阈值筛选的全历史热点。
- Collapse threshold details, merge single directory chains and explain partial commit coverage next to linked commits. / 断层抽屉默认折叠判定详情，合并只有一个改动分支的冗余祖先目录，在关联提交旁说明覆盖限制。
- Keep both desktop chart controls fixed on the title row. Interaction tips and the major shifts legend share the second row. / 桌面图表切换维度和纵轴时按钮位置固定，操作提示与大幅变动图例独占第二行。
- Group build files, configuration and plain text as Build, Config and Text. The chart, PNG and Markdown use the same eight peak-ranked groups plus Other. / 构建、配置和纯文本文件分别归入 Build、Config、Text，图表、PNG 和 Markdown 统一按选区峰值取前八组，其余归入「其他」。
- Show the three largest contributors to Other in the drawer and list them in Markdown when Other reaches 5% of lines at the end of the selection. / 「其他」抽屉显示组内占比前三项，选区末片「其他」占总行数达 5% 时，Markdown 摘要同步列出主要构成。
- Label full-history hotspots in cropped views and refine Chinese ranking labels. / 裁剪时间窗后热点抽屉标明「全历史」，统一中文排行文案。

## v0.4.1 — 2026-12-31

- Align surviving lines, commit counts, directory shares and the five most changed files across the page, PNG, Markdown and reopened HTML. / 统一页面、PNG、Markdown 和重开 HTML 的存活行数、提交数、目录占比与选区修改次数前五。
- Add a one-click external sharing preset and show which data remains. Record redactions across exports. Markdown lists only the number of exclusion rules. / 对外分享可一键全选脱敏，导出前提示保留内容，重开后显示实际脱敏项。Markdown 仅列排除规则数量。
- Show exact dates for short ranges and include scope and UTC dates in PNGs. Limit early years to observed history, label hidden merges and mark remote links. / 短时间窗精确到日，PNG 标明范围和 UTC 日期。早期代码年份限定在实际历史内，抽屉标明隐藏的合并提交数和远端链接。
- Group sharing actions on narrow screens and add touch hints. Move exclusion diagnostics to `--verbose` and fall back to Explorer on WSL2. / 窄屏收拢分享入口，触屏提示改为点按。排除采样明细移至 `--verbose`，WSL2 可回退到 Explorer 打开预览。

## v0.4.0 — 2026-12-31

- **Interval-boundary incremental blame.** Use `prevSha..currSha` with a 4-byte-per-line origin index; boundaries other than `prevSha` automatically fall back to segmented `-L` or full blame, matching full results 100%. / **区间边界增量 blame 引擎。** 使用 `prevSha..currSha` 与每行 4 字节来源索引表；非 `prevSha` 边界自动分段 `-L` 或全量回退，与全量结果 100% 一致。
- Parse streamed Buffer batches to substantially reduce Node.js parsing overhead. / 采用 Buffer 批次流式解析，大幅降低 Node.js 解析开销。
- Raise default blame concurrency to available CPUs (up to 12); add `--jobs <n>` and `--no-incremental` for concurrency control and full-blame comparisons. / 放开默认 blame 并发度至可用 CPU 数（上限 12），新增 `--jobs <n>` 与 `--no-incremental`，支持并发控制与全量对照。
- Run source-attribution `diff-tree` queries with bounded concurrency. / 来源归因 `diff-tree` 查询改为受限并发执行。
- **Redis end-to-end benchmark:** 36 snapshots, 4 CPUs, no cache: **379.20s → 68.86s (5.51× faster)**. / **Redis 端到端实测：** 36 切片、4 CPU、无缓存，**379.20s → 68.86s（提速 5.51×）**。

## v0.3.0 — 2026-12-31

- **Large repositories and Monorepos.** Add repeatable `--include <path>` scope scanning, a shared commit pool in Schema v3 and incremental view projection. The synthetic 10K-path × 36-snapshot browser gate checks exclusion/restoration P95 < 200 ms in all three dimensions. / **大仓与 Monorepo 引擎。** 新增 `--include <path>` 作用域扫描、Schema v3 公共提交池瘦身与增量投影；10K 路径 × 36 片合成夹具门禁校验三种维度的排除/恢复 P95 < 200ms。
- **Multidimensional strata.** Switch between year, directory and language views, automatically drill one directory level deeper within a single root such as `--include src`, inspect groups in the drawer and export matching PNGs. / **多维地层视图。** 新增按年份 / 按目录 / 按语言切换，`--include` 单根目录自动下钻一级、分组抽屉下钻与 PNG 同步导出。
- **Clean sharing and investigation.** Export share HTML with excluded paths physically removed, optional commit-title hiding and remote-address removal. Copy a Markdown health summary, open commits on the remote (including `--remote-url` overrides) or copy `git show`. / **洁净分享与排查闭环。** 新增洁净分享 HTML 导出，支持物理剥离已排除路径、隐藏提交标题和剥离远端地址；一键复制 Markdown 体检摘要、Commit 远端直达（含 `--remote-url`）与一键复制 `git show`。
- Align branch and scope metadata beside the repository title, add Tcl recognition and keep the summary's remaining languages together as a trailing Other. / 标题栏统一分支与范围元信息样式、顺序和基线，补全 Tcl 识别，摘要将剩余语言统一汇总为末尾的 Other。

## v0.2.4 — 2026-12-30

- Pair the Lines and Percentage views with adaptive vertical ticks. Remove duplicate header metrics, simplify terminology, add interaction hints and hide the default ignore notice when no rules apply. / 纵轴改为对称的「行数 / 占比」两种模式，刻度自适应。精简顶部重复指标，简化术语，补充交互引导，默认忽略规则未生效时隐藏提示。
- Replace playback controls with a dual-handle time range slider below the chart and label years directly on the color bands at the right edge. / 移除演进播放控件，新增底部双滑块时间范围选择器，在右侧色带上直接标注年份。
- Keep excluded items dimmed in the drawer for in-place restoration. Show persistent exclusion tags and a copy-command button at the top, with a five-second undo bar at the bottom. / 抽屉内已排除项原地置灰，可直接恢复。顶部常驻已排除标签条，支持复制命令，底部提供 5 秒撤销浮条。
- Add an interactive CLI branch picker via `--pick-branch` and hints for switching branches. / 新增 CLI `--pick-branch` 交互式分支选择与分支切换提示。

## v0.2.3 — 2026-12-30

- Separate the drawer header from the scrolling body to prevent text overlap. / 抽屉头部与正文滚动容器分离，修复滚动时正文与头部重叠的问题。
- Rework PathLabel to remove duplicate paths on hover, keep collapsed paths on one line and expand only truncated paths in place on click. / 重写 PathLabel，去除悬停时的重复路径，默认单行省略，仅实际截断的路径可点击原地展开。
- Prioritize Latin monospace fonts to improve spacing around file extension dots. / 优先使用英文等宽字体，改善文件扩展名中句点周围的间距。
- Correct the Chinese file ranking heading in the drawer. / 将抽屉中文标题“文件数 · Top 10”修正为“文件 · Top 10”。

## v0.2.2 — 2026-12-30

- Keep the English drawer's Exclude buttons on one line in aligned fixed columns; widen the desktop drawer to 560px while preserving overflow-free layout at 375px. / EN 抽屉 Exclude 按钮单行固定列对齐，桌面抽屉加宽至 560px，375px 无横向溢出。
- Correct the vertical-axis unit to `%` in 100% stacked mode. / 100% 堆叠模式纵轴单位修正为 `%`。
- Prevent future snapshot tooltips when hovering over unplayed areas during playback or pause. / 演进回放及暂停态悬停未播放区域不再弹出未来 Tooltip。
- Refine interval drawer line/day precision, the bilingual Fault type label and visible/total commit counts when Merge filtering truncates the list. / 优化区间抽屉行数与天数精度、Fault type / 断层类型标签，以及 Merge 过滤后列表截断时的可见与总关联提交计数文案。

## v0.2.1 — 2026-12-30

- Add `-h` / `--help` with all CLI options, defaults and common examples. / 新增 `-h` / `--help`，列出全部 CLI 选项、默认值与常用示例。
- Add `-v` / `--version`, reading the current version from `package.json`. Help and version commands exit successfully outside Git repositories without analysis, cache writes or report generation. / 新增 `-v` / `--version`，从 `package.json` 读取当前版本；帮助与版本命令可在非 Git 目录正常退出，不触发分析、缓存写入或报告生成。

## v0.2.0 — 2026-12-30

- Show complete, partial, timed-out, skipped, missing and invalidated source coverage at both drilldown entrances, with bilingual limits, progress and retained candidates. / 两处钻探入口呈现双语归因覆盖、预算限制、进度与保留候选。
- Remove duplicate total-line units and playback dates; prioritize already-filtered cache anomalies in the diagnosis. / 去除重复单位与回放日期，诊断优先说明默认已过滤缓存异常。
- Add deterministic cache-noise and 10K-path browser fixtures, integration acceptance and phase/size/coverage benchmark metrics. / 增加缓存异常与万路径确定性夹具、集成验收和分项压测指标。
- Document compound fault thresholds, long-window limitations, merge investigation budgets, local committed ignore-revision lists, JSON v2 migration and automatic v1 cache invalidation. / 补齐复合断层、长窗限制、Merge 查询预算、本地已提交忽略列表、JSON v2 迁移与 v1 缓存自动失效说明。
- Exported HTML retains recoverable original paths despite view exclusions; review before public sharing. Real large-repository benchmarking remains outstanding. / 导出 HTML 保留可恢复原始路径，分享前须检查；真实大仓基准待补齐。
- Known performance limitation: on the synthetic 10K-path × 36-snapshot fixture, file exclusion p95 was 836.3 ms and directory exclusion p95 was 800.3 ms, both exceeding the 200 ms target; restoration p95 was 32.0 ms and second HTML export p95 was 77.4 ms. Environment: Ryzen 7 PRO 4750U / 4 logical CPUs / 15.62 GiB / WSL2 / Chromium 159.0.8154.58, 30 samples per interaction after three warmups. Real large-repository benchmarking remains unverified; incremental projection optimization will be evaluated next. / 已知性能限制：10K 路径 × 36 片合成夹具下，文件排除 p95 为 836.3 ms、目录排除 p95 为 800.3 ms，均超过 200 ms 目标；恢复 p95 为 32.0 ms，二次 HTML 导出 p95 为 77.4 ms。环境：Ryzen 7 PRO 4750U / 4 逻辑 CPU / 15.62 GiB / WSL2 / Chromium 159.0.8154.58，预热 3 次后每类交互采样 30 次。真实大仓基准尚未验证，后续计划评估增量投影优化。

## v0.1.0

### Added

- Trace surviving lines across first-parent snapshots sampled by UTC committer time. Each layer groups lines by the UTC author year reported by Git blame. Only files untouched throughout a sampling interval reuse previous counts.
- Explore the interactive SVG chart in the light Geological Survey Atlas or dark Darkroom Seismograph theme. Switch between English and Simplified Chinese and hover for snapshot readings.
- Open the core sample drawer to inspect top directories, files and related commits. Faults show net changes above 25% of the previous nonzero total. Rework hotspots show the top 5% cutoff and the five-edit minimum.
- Preview reports over a local HTTP server bound to `127.0.0.1`, or use `--out` to save a self-contained HTML file. Reopen it offline to explore the chart, save another HTML copy or export a 2× PNG.
- Analyze committed history locally without changing branches, the index or working files. Existing output files require `--force` to overwrite.
- Cache reports in the system temporary directory by repository, resolved commit and slice count. Invalid or corrupt entries trigger recomputation. Use `--no-cache` to skip cache reads and writes.
