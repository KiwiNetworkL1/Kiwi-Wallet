// Check the distribution against the wallet source snapshot, including extra files.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const expected = JSON.parse(readFileSync(new URL('./wallet-files.json', import.meta.url)))
const actual = {}
function visit(dir, prefix) {
  for (const item of readdirSync(dir, { withFileTypes:true })) {
    const key = prefix + item.name
    const path = join(dir, item.name)
    if (item.isDirectory()) visit(path, key + '/')
    else {
      assert.ok(item.isFile(), 'Unexpected file type in dist/')
      actual[key] = createHash('sha256').update(readFileSync(path)).digest('hex')
    }
  }
}
visit(dist, '')
assert.deepEqual(actual, expected)
console.log('Verified ' + Object.keys(actual).length + ' Wallet v24 files.')
