import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CLIENT_EXTERNALS } from '../tsdown.config.ts'

/**
 * The browser bundle must take React and react-dom from the host module
 * table. DSH 0.2.2-rc.5 and 0.2.3-alpha.3 both seed `react-dom` and
 * `react-dom/client` there. Bundling react-dom 18 next to the host's React
 * 19 throws while reading `ReactCurrentBatchConfig` (#176).
 */
describe('client bundle externals', () => {
  it('leaves react and react-dom for the host to provide', () => {
    expect(CLIENT_EXTERNALS).toEqual(expect.arrayContaining([
      'react',
      'react/jsx-runtime',
      'react-dom',
      'react-dom/client',
    ]))
  })

  it('accepts the host React 18 and React 19 lines without requiring either at install time', () => {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
      peerDependencies: Record<string, string>
      peerDependenciesMeta: Record<string, { optional?: boolean }>
    }
    expect(manifest.peerDependencies.react).toBe('>=18.2.0 <20')
    expect(manifest.peerDependencies['react-dom']).toBe('>=18.2.0 <20')
    expect(manifest.peerDependencies.react).not.toContain('<19')
    expect(manifest.peerDependenciesMeta.react?.optional).toBe(true)
    expect(manifest.peerDependenciesMeta['react-dom']?.optional).toBe(true)
  })
})
