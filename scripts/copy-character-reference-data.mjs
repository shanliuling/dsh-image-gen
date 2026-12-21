import { mkdir, copyFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const source = join(root, 'src', 'character-reference', 'data')
const target = join(root, 'lib', 'types', 'character-reference', 'data')
const files = [
  'pose-zh.json',
  'costume-zh.json',
  'portrait-zh.json',
  'costume-shisei-zh.json',
  'costume-anime-zh.json',
  'costume-gia-anime-zh.json',
]

await mkdir(target, { recursive: true })
await Promise.all(files.map(file => copyFile(join(source, file), join(target, file))))
