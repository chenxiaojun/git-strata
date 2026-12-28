import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { StrataReport } from '../../src/shared/schema.js'

export const cli = (args: string[], nodeArgs: string[] = []) =>
  promisify(execFile)(process.execPath, [...nodeArgs, 'dist/cli/index.js', ...args], { timeout: 8000 })

export async function jsonReport(path: string, ...args: string[]): Promise<StrataReport> {
  const { stdout } = await cli([path, '--json', ...args])
  return JSON.parse(stdout)
}
