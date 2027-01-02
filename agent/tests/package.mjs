// Build once, then exercise the shipped files in a clean install without the parent repository.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const temp = await mkdtemp(join(await realpath(tmpdir()), 'image-gen-package-'))
const npm = process.env.npm_execpath
assert.ok(npm, 'Run npm run test:package')
try {
  const [packed] = JSON.parse(execFileSync(process.execPath, [npm, 'pack', '--json', '--ignore-scripts', '--pack-destination', temp], { encoding: 'utf8' }))
  const entries = packed.files.map(entry => entry.path)
  assert.ok(entries.includes('dist/cli.mjs'))
  assert.ok(entries.includes('打开设置.cmd'))
  assert.ok(entries.includes('dist/ui/index.html'))
  assert.ok(entries.includes('skills/image-gen/SKILL.md'))
  assert.ok(entries.includes('打开工作台.cmd'))
  assert.ok(entries.includes('dist/ui/workbench.js'))
  for (const name of ['app.html', 'app.js', 'panel.js', 'card.js']) assert.ok(entries.includes('dist/ui/' + name))
  assert.ok(entries.some(name => name.startsWith('dist/character-reference/data/')))
  assert.ok(!entries.some(name => name.startsWith('src/') || name.includes('node_modules')))
  await writeFile(join(temp, 'package.json'), '{"private":true}')
  execFileSync(process.execPath, [npm, 'install', '--ignore-scripts', '--no-audit', '--no-fund', join(temp, packed.filename)], {
    cwd: temp, stdio: 'inherit', timeout: 180000,
  })
  const cli = await realpath(join(temp, 'node_modules', 'dsh-image-gen-agent', 'dist', 'cli.mjs'))
  assert.ok(cli.startsWith(temp))
  execFileSync(process.execPath, ['--test', resolve('tests/runtime.test.mjs'), resolve('tests/app.test.mjs')], {
    cwd: temp, stdio: 'inherit', env: { ...process.env, TEST_PACKED_CLI: cli },
  })
} finally {
  await rm(temp, { recursive: true, force: true })
}
