import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'

let local = {}
try {
  local = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'))
} catch (error) {
  if (error.code !== 'ENOENT') throw error
}
function setting(key, fallback) {
  return process.env[key] ?? local[key] ?? fallback
}
function int(key, fallback, min, max) {
  const value = setting(key, String(fallback))
  if (!/^[0-9]+$/.test(value) || Number(value) < min || Number(value) > max)
    throw new Error(`${key} must be an integer from ${min} to ${max}`)
  return Number(value)
}
export const port = int('KIWI_WALLET_PORT', 4174, 1024, 65535)
export const timeout = int('KIWI_RPC_TIMEOUT_MS', 15000, 1000, 60000)
export const network = setting('KIWI_RPC_NETWORK', 'devnet')
if (!['devnet', 'testnet'].includes(network))
  throw new Error('Choose devnet or testnet for KIWI_RPC_NETWORK')
