// Stage only the pinned, validated node files in a fresh folder.
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'

if (process.argv.length !== 3) throw new Error('Usage: npm run test:full -- PATH_TO_UNPACKED_KIT')
const root = resolve(process.argv[2])
const files = JSON.parse(readFileSync(new URL('./node-files.json', import.meta.url)))
const copy = mkdtempSync(join(tmpdir(), 'kiwi-test-engine-'))
try {
  for (const [name, expected] of Object.entries(files)) {
    const data = readFileSync(join(root, name))
    if (createHash('sha256').update(data).digest('hex') !== expected)
      throw new Error('Node file does not match the pinned Devnet kit: ' + name)
    const target = join(copy, name)
    mkdirSync(dirname(target), { recursive:true })
    writeFileSync(target, data, { flag:'wx' })
  }
  const result = spawnSync(process.execPath, ['--test', 'tests/*.mjs'], {
    cwd: new URL('../', import.meta.url),
    env: { ...process.env, KIWI_TEST_COPY:copy }, stdio:'inherit'
  })
  if (result.error) throw result.error
  process.exitCode = result.status ?? 1
} finally {
  rmSync(copy, { recursive:true, force:true })
}
