import { access } from 'node:fs/promises'

for (const file of ['dist/index.js', 'dist/types/index.d.ts']) {
  await access(file)
}
console.log('Verified prebuilt distribution artifacts.')
