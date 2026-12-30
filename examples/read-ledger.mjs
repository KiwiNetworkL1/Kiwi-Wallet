import { network, timeout } from '../scripts/config.mjs'
const base = 'https://scan.kiwinetwork.org/api/' + network
const expected = 'kiwi-' + network + '-1'
async function read(path) {
  const response = await fetch(base + path, {
    method: 'GET', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(timeout)
  })
  if (!response.ok) throw new Error('RPC HTTP ' + response.status)
  return response.json()
}
const { chainId, height, head } = await read('/head')
if (chainId !== expected || !Number.isSafeInteger(height) || height < 0 || !/^[0-9a-f]{64}$/.test(head))
  throw new Error('Unexpected network or invalid head')
const block = await read('/blocks/' + height)
if (block.chainId !== expected || block.height !== height || block.hash !== head)
  throw new Error('Block does not match the recorded head')
console.log(JSON.stringify({ chainId, height, head, transactionId: block.event?.id ?? null }, null, 2))
