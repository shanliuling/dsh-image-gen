import { mkdir, copyFile, chmod, cp } from 'node:fs/promises'
import { isBuiltin } from 'node:module'
import { fileURLToPath } from 'node:url'
import { build } from 'rolldown'
import pkg from './package.json' with { type: 'json' }

const runtime = Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })
const external = name => isBuiltin(name) || runtime.some(id => name === id || name.startsWith(id + '/'))
await mkdir('dist', { recursive: true })
await build({
  input: './src/cli.ts',
  external,
  transform: { target: 'es2022', define: { __VERSION__: JSON.stringify(pkg.version) } },
  // Allow only the declared runtime imports, even on a machine with DSH installed.
  plugins: [{
    name: 'standalone',
    resolveId(id, importer) {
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
await build({
  input: './browser/main.tsx',
  platform: 'browser',
  tsconfig: '../tsconfig.json',
  transform: { target: 'es2022', define: { 'process.env.NODE_ENV': '"production"' } },
  plugins: [{
    name: 'standalone-storage',
    transform(code, id) {
      if (id.endsWith('plugin-i18n.ts')) return code
        .replace('密钥保存在 DSH，页面不回显。', '密钥在本机加密保存，页面不回显。')
        .replace('关闭后默认保存到 DSH 内部，仍可在对话和素材库播放。', '关闭后保存在本机，仍可在素材库播放。')
        .replaceAll('DSH 后端', '本机工作台').replaceAll('DSH Host', '本机工作台')
        .replace('无法连接到 DSH。请确认 DSH 正在运行', '无法连接到工作台。请确认本机服务正在运行')
        .replace('DSH 无法连接到服务商', '工作台无法连接到服务商')
    },
    resolveId(id) {
      if (id === './canvas-storage.js') return fileURLToPath(new URL('./browser/canvas.ts', import.meta.url))
      if (id.startsWith('@deepseek-ai/')) throw new Error('Unexpected host dependency: ' + id)
    },
  }],
  output: { dir: 'dist/ui', format: 'esm', minify: true, codeSplitting: false, entryFileNames: 'workbench.js' },
})
