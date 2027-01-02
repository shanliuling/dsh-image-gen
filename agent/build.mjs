import { mkdir, copyFile, chmod, cp } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { isBuiltin } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'rolldown'
import pkg from './package.json' with { type: 'json' }

const runtime = Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })
// A long-running MCP process and the UI it reads from disk can be different
// builds of the same package version. Stamp both halves in a single build.
const buildId = randomBytes(6).toString('hex')
const define = { __VERSION__: JSON.stringify(pkg.version), __BUILD_ID__: JSON.stringify(buildId) }
const external = name => isBuiltin(name) || runtime.some(id => name === id || name.startsWith(id + '/'))
await mkdir('dist', { recursive: true })
await build({
  input: './src/cli.ts',
  external,
  transform: { target: 'es2022', define },
  // Allow only the declared runtime imports, even on a machine with DSH installed.
  plugins: [{
    name: 'standalone',
    resolveId(id, importer) {
      if (id === './dsh-home.js') return fileURLToPath(new URL('./src/project.ts', import.meta.url))
      if (id === './workspace-save.js' && importer?.replaceAll('\\', '/').endsWith('/src/index.ts'))
        return fileURLToPath(new URL('./src/workspace-output.ts', import.meta.url))
      if (id === '@deepseek-ai/dsh-credentials' || id === '@deepseek-ai/dsh-tools')
        return fileURLToPath(new URL('./src/standalone.ts', import.meta.url))
      if (['@deepseek-ai/schemastery', '@deepseek-ai/cosmokit', 'mediabunny'].includes(id)) return
      if (!external(id) && !id.startsWith('.') && !id.startsWith('/') && !/^[A-Za-z]:/.test(id)) {
        throw new Error('Unexpected runtime dependency: ' + id)
      }
    },
  }],
  output: { dir: 'dist', cleanDir: true, format: 'esm', entryFileNames: 'cli.mjs', chunkFileNames: '[name].mjs' },
})
await chmod('dist/cli.mjs', 0o755)
await copyFile('../LICENSE', 'dist/LICENSE')
await cp('../src/character-reference/data', 'dist/character-reference/data', { recursive: true })
await cp('ui', 'dist/ui', { recursive: true })
for (const [entry, file] of [['main', 'workbench'], ['card', 'card']]) await build({
  input: './browser/' + entry + '.tsx',
  platform: 'browser',
  tsconfig: '../tsconfig.json',
  transform: { target: 'es2022', define: { ...define, 'process.env.NODE_ENV': '"production"' } },
  plugins: [{
    name: 'standalone-storage',
    resolveId(id) {
      if (id === './canvas-storage.js') return fileURLToPath(new URL('./browser/canvas.ts', import.meta.url))
      if (id.startsWith('@deepseek-ai/')) throw new Error('Unexpected host dependency: ' + id)
    },
  }],
  output: { dir: 'dist/ui', format: 'esm', minify: true, codeSplitting: false, entryFileNames: file + '.js' },
})
console.log(`dsh-image-gen-agent ${pkg.version} · build ${buildId}`)
