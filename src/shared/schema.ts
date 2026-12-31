export type Counts = Record<number, number>
export interface Commit {
  sha: string
  authoredAt?: number
  authorYear: number
  committedAt: number
  subject: string
  merge: boolean
}

export interface Ranking {
  files: { path: string; lines: number }[]
  directories: { path: string; lines: number }[]
  fileTotal: number
  directoryTotal: number
}

export interface Snapshot {
  sha: string
  timestamp: number
  effectiveTime: number
  totalLines: number
  fileCount: number
  cohortLines: Counts
  drilldown: Record<number, Ranking & { commits: number[] }>
}

export interface FaultPolicy {
  small: number
  large: number
  minLines: number
  maxFloor: number
  smallRate: number
  rate: number
  velocity: number
  bulkLines: number
  bulkRate: number
  groupDays: number
}

export interface Fault extends Ranking {
  interval: number
  group: number
  marker: boolean
  from: string
  to: string
  before: number
  after: number
  delta: number
  rate: number | null
  days: number
  base: number
  floor: number
  threshold: number
  lines30: number
  rate30: number
  kind: 'change' | 'bulk_import' | 'bulk_removal'
  reasons: ('rate' | 'velocity' | 'bulk')[]
  commits: number[]
}

export interface Hotspot {
  path: string
  count: number
  cutoff: number
  minimum: number
  percentile: number
  commits: number[]
}

// events[pathId] 按切片升序，null 表示删除，空状态表示存在的空文件。
export interface PathState {
  lines: Counts
  origins: number[]
  // 多来源文件按 origins 顺序保存各提交的存活行数，单来源直接用文件总行数。
  originLines?: number[]
  large?: { content: number; bytes: number }
}
export interface PathHistory {
  paths: string[]
  states: PathState[]
  events: [slice: number, state: number | null][][]
}

export interface ExcludedCount {
  files: number
  lines: number
  binary: number
  unknown: number
}
export interface ExcludedSlice {
  baseline: number
  cache: ExcludedCount
  custom: ExcludedCount
}
export interface Noise {
  slice: number
  reason: 'generated' | 'same_content' | 'same_size' | 'bulk_import' | 'cache_growth' | 'large_cache'
  lines: number
  paths: number[]
  copies?: number
  bytes?: number
  excluded?: boolean
}

export interface ChangeStat {
  sha: string
  added: number
  deleted: number
  net: number
}
export interface Attribution {
  interval: number
  scope: 'window' | 'paths' | 'cache'
  status: 'complete' | 'partial' | 'timeout' | 'skipped' | 'invalidated'
  limits: string[]
  enumerated: number
  processed: number
  eligible: number
  top: ChangeStat[]
  trigger?: ChangeStat
  otherParents?: ChangeStat[]
  pathIds: number[]
}

export interface StrataReport extends PathHistory {
  schemaVersion: number
  sanitized?: boolean
  redactions?: { trim: boolean; hideTitles: boolean; hideRemote: boolean }
  // 主线触及记录包含创建和删除，修改排名则沿用热点的重命名继承口径。
  touches?: { path: string; commits: number[] }[]
  modifications?: { path: string; commits: number[] }[]
  repository: { remoteUrl?: string; name: string; branch: string; headSha: string | null; shallow: boolean }
  analysis: {
    slices: number
    include: string[]
    exclude: string[]
    ignoreRevs: { requested: boolean; count: number }
    policy: FaultPolicy
  }
  summary: { commitCount: number; fileCount: number; totalLines: number; dateRange: number[] }
  cohorts: number[]
  snapshots: Snapshot[]
  faults: Fault[]
  faultGroups: { representative: number; members: number[] }[]
  hotspots: Hotspot[]
  commits: Commit[]
  // 零基区间 i 对应切片 i → i+1，存入 (from, to] 主线的提交字典索引。
  intervals: number[][]
  excluded: ExcludedSlice[]
  noise: Noise[]
  attribution: Attribution[]
  warnings: string[]
}
