/**
 * Point every spec at a throwaway DSH home. The raw-image vault, video plans
 * and caches resolve below DSH_HOME, so a spec that forgets its own override
 * must never write into the developer's real `~/.dsh`.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'

const home = mkdtempSync(join(tmpdir(), 'dsh-image-gen-test-home-'))
process.env.DSH_HOME = home
afterAll(() => { rmSync(home, { recursive: true, force: true }) })
