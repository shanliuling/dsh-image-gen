/** DSH home resolution shared by every plugin path that stores data below the host's home. */
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Resolve the DSH home with the host's precedence: an explicit non-blank path,
 * then a non-blank `DSH_HOME`, then `~/.dsh`. A leading `~` expands to the OS
 * home and a relative value resolves against the process directory, matching
 * `resolveDshHome` in `@deepseek-ai/dsh-home-paths`.
 * @param configured - explicit home override, such as a test fixture directory.
 * @returns the absolute DSH home path.
 */
export function resolveDshHome(configured?: string): string {
  const fromEnv = process.env.DSH_HOME
  const selected = configured?.trim() || (fromEnv !== undefined && fromEnv.trim().length > 0 ? fromEnv : join(homedir(), '.dsh'))
  if (selected === '~') return homedir()
  return resolve(selected.startsWith('~/') || selected.startsWith('~\\') ? join(homedir(), selected.slice(2)) : selected)
}
