# git-strata

查看 Git 历史中每一年写下的代码还剩多少行，点击岩层追溯相关文件和提交。

**[Live Demo · Redis](https://chenxiaojun.github.io/git-strata/)** · [English](README.md)

## 安装

直接运行（无需全局安装）：

```sh
npx git-strata
```

或全局安装：

```sh
npm install -g git-strata
git-strata
```

需要 Node.js 22+ 和 Git。

在本地 Git 仓库中运行命令打开预览，按 Ctrl+C 停止服务。

![查看 Redis 图中标记为 2011-10 的断层，排除 deps/ 后按语言高亮 C 代码](https://raw.githubusercontent.com/chenxiaojun/git-strata/main/assets/demo-jemalloc.gif)

## Redis 在 2011 年 4 月至 10 月的增长来自哪里？

在线演示基于 Redis 官方默认开发分支 `unstable`，固定在提交 [`2c5cf6da`](https://github.com/redis/redis/commit/2c5cf6da318c4f6ba4d9ad4528ce8f401c336ec0)，使用 36 个快照，覆盖 2009 年 3 月至 2026 年 12 月的代码演进历史。

在 2011 年 4 月至 10 月的采样区间（图中标记为 `2011-10`），仓库的净变化为 **+66,094** 行。`deps/` 的净变化为 **+69,913** 行，主要来自 jemalloc 和 Lua。排除 `deps/` 后，其余文件的净变化为 **−3,819** 行。

点击 **2011-10** 虚线，或展开 shifts 列表选择同名条目。在抽屉中查看各目录的变化，再排除 `deps/` 对比结果。

## 如何读图

默认使用英文和浅色主题。工具栏可切换中英文与深浅主题。

- 按年份、目录或编程语言查看岩层。时间从左向右推进，层厚表示存活行数。
- 悬停查看行数，点击岩层或虚线变化点查看相关文件和提交。
- 排除或恢复路径，查看实时重算后的图表和统计。
- 导出 2 倍分辨率的 PNG，或分享可离线打开、交互和再次导出的单文件 HTML。

## 统计口径与限制

- 沿第一父提交链按提交者时间采样。快照中存活的文本行按 Git blame 的作者年份归属，时间均用 UTC。注释、空行和文档也计入，行数不代表代码质量。
- Shift 标记相邻快照间的存活行数净变化，不能用来衡量增删总量或重构次数。
- 采样间隔越长，越容易掩盖中间波动。可增大 `--slices` 查看更短的区间。
- 归因查询受时间和数据量限制，候选提交可能不完整。
- 格式化、跨文件移动和浅克隆会影响行龄。可用 `--respect-ignore-revs` 忽略指定修订。

大仓库分析需要一定时间。一次 Redis 冷跑在 4 vCPU、36 个快照下耗时约 69 秒。统计规则、测试条件和限制见 [docs/methodology.md](docs/methodology.md)。

## 常用命令与参数

```sh
npx git-strata --out strata.html
npx git-strata --include src --out strata-src.html
npx git-strata --exclude 'deps/**' --slices 72
```

`git-strata [repo-path] [options]`

<details>
<summary>查看命令行参数</summary>

| 参数 | 行为 |
| --- | --- |
| `repo-path` | 目标工作区路径，默认当前目录。 |
| `--branch <name>` | 分析指定本地或远端跟踪分支，默认 HEAD。 |
| `--pick-branch` | 在终端中交互选择分支（仅 TTY），不能与 `--branch` 同用。 |
| `--include <path>` | 仅扫描指定相对文件或目录，可重复传入。排除规则在此范围内生效。 |
| `--remote-url <url>` | 覆盖 origin，使用仓库 Web 地址或提交模板，如 `https://host/group/repo/-/commit/{sha}`。 |
| `--slices <N>` | 切片数量上限，须为正整数，默认 36。设为 1 时只分析最后一次提交。 |
| `--jobs <n>` | blame 并发度，须为正整数，默认取可用 CPU 数，上限 12。 |
| `--no-incremental` | 禁用增量引擎，改用全量 blame。对照时配合 `--no-cache`。 |
| `--port <port>` | 指定 1 到 65535 之间的端口，默认自动选择空闲端口。 |
| `--no-open` | 打印预览地址，不自动打开浏览器。 |
| `--verbose` | 在标准错误中显示末片排除明细和采样峰值。 |
| `--out <file.html>` | 在已有目录中写出离线报告，不启动服务。 |
| `--force`、`-f` | 允许 `--out` 覆盖已有文件。 |
| `--exclude <glob>` | 可重复指定相对路径规则，例如 `--exclude 'generated/**'`。用引号防止 Shell 展开。 |
| `--respect-ignore-revs` | 从目标提交中读取本仓 `blame.ignoreRevsFile` 指定的修订列表。 |
| `--no-cache` | 禁用缓存读取和写入。 |
| `--json` | 将报告输出到标准输出后退出，不生成 HTML。 |

</details>

## 隐私与分享

分析仅读取已提交的历史，不切换分支、不暂存修改、不上传数据。预览仅监听 `127.0.0.1`。安装后可离线分析和查看报告。

缓存写入 `os.tmpdir()/git-strata-cache/`。报告和缓存不保存源码全文、完整差异、作者邮箱字段或仓库与缓存的绝对路径。报告可能包含仓库名、分支名、相对路径、提交 ID、标题和远端地址。

**普通报告可恢复排除的路径，也可重置时间窗查看完整时间轴。** 导出 HTML 时，选择「对外分享（全选脱敏）」可永久移除已排除路径、隐藏提交标题和远端地址。三项可分别勾选，有排除项时默认仅勾选路径移除。脱敏后的 HTML（Clean HTML）仍可能通过名称、路径和提交 ID 识别仓库，分享前请检查。

## 详细文档与开发

[英文方法文档](docs/methodology.md) 说明采样、Shift、热点、来源归因、JSON、缓存和性能基准。

使用 Git、Node.js 22.12+ 和 pnpm 9.15.3。集成测试和浏览器测试会调用打包后的 CLI，请先构建。

```sh
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run build
node dist/cli/index.js --no-open
```

按 Ctrl+C 停止预览。如本机尚无可用的 Chromium，首次运行浏览器测试前需安装。

```sh
pnpm run test
pnpm exec playwright install chromium
pnpm run test:e2e
pnpm run bench
pnpm run bench --fixture
npm pack --dry-run
```

运行 `pnpm run dev:web` 可预览示例界面。

## 许可证

[MIT](LICENSE)
