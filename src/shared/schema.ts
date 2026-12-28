export type Counts = Record<number, number>
export interface Commit {
  sha: string
  authorYear: number
  committedAt: number
  subject: string
}

export interface Ranking {
  files: { path: string; lines: number }[]
  directories: { path: string; lines: number }[]
}

export interface Snapshot {
  sha: string
  timestamp: number
  totalLines: number
  fileCount: number
  cohortLines: Counts
  drilldown: Record<number, Ranking & { commits: string[] }>
}

export interface Fault extends Ranking {
  from: string
  to: string
  before: number
  after: number
  delta: number
  rate: number
  threshold: number
  commits: string[]
}

export interface Hotspot {
  path: string
  count: number
  cutoff: number
  minimum: number
  percentile: number
  commits: string[]
}

export interface StrataReport {
  schemaVersion: number
  repository: { name: string; branch: string; headSha: string | null; shallow: boolean }
  summary: { commitCount: number; fileCount: number; totalLines: number; dateRange: number[] }
  cohorts: number[]
  snapshots: Snapshot[]
  faults: Fault[]
  hotspots: Hotspot[]
  commits: Commit[]
  warnings: string[]
}
