import fs from 'node:fs'
const s = fs.readFileSync('C:/Users/User/Documents/_code/github/dsh-image-gen/src/ratio-labels.ts', 'utf8')
for (const k of ['9:21', '2:3', '1:2', '1:3', '1:4', '1:8', '9:16']) {
  const line = s.split('\n').find(l => l.includes(`'${k}'`))
  const ru = line.split('ru: ')[1].replace(/^[,' ]+|,? ?}?,?$/g, '')
  console.log(k, JSON.stringify(ru))
}
