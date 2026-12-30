// Devnet only. Opened links are untrusted requests, never signing instructions.
// No callback URL, price, arbitrary payload or private wallet field can pass.
const origins = Object.freeze({
  live:'https://seeds.kiwinetwork.org',
  temp:'https://kiwi-seeds.funnydragonfly16.chatgpt.site'
})
const wallet = a => typeof a === 'string' && /^kc[0-9a-f]{64}$/.test(a) && a !== 'kc'+'0'.repeat(64)
export const seedPrice = 1_000_000
export const seedFee = 65
export const seedName = name => typeof name === 'string' && name.length >= 3 && name.length <= 32 &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)
export const seedKinds = Object.freeze(['seedClaim','seedPrimary','seedTransfer'])

export function parseSeedRequest(hash) {
  if (typeof hash !== 'string' || hash.length > 700 || !hash.startsWith('#seeds?')) return null
  const p = new URLSearchParams(hash.slice(7))
  const op = p.get('op'), state = p.get('state'), site = p.get('site'), lang = p.get('lang') || 'fr'
  const allowed = ['op','state','site','lang','account']
  if (op !== 'connect') {
    if (!seedKinds.includes(op) || !seedName(p.get('name'))) return null
    allowed.push('name')
    if (op === 'seedTransfer') {
      if (!wallet(p.get('recipient'))) return null
      allowed.push('recipient')
    }
  }
  for (const k of p.keys()) if (!allowed.includes(k) || p.getAll(k).length !== 1) return null
  if (!Object.hasOwn(origins,site) || !/^[0-9a-f]{32}$/.test(state) ||
      !['en','fr'].includes(lang) || (p.has('account') && !wallet(p.get('account')))) return null
  return Object.freeze({op,state,site,lang,origin:origins[site],name:p.get('name'),
    account:p.get('account'),recipient:p.get('recipient')})
}

export function seedReturn(request,result,account,tx) {
  const {site,state} = request
  if (!Object.hasOwn(origins,site) || !/^[0-9a-f]{32}$/.test(state)) throw Error('TRANSACTION')
  const p = new URLSearchParams({state,result})
  if (result !== 'cancel') {
    if (result !== (request.op === 'connect' ? 'connected' : 'success') || !wallet(account)) throw Error('TRANSACTION')
    p.set('account',account)
    if (result === 'success') {
      if (typeof tx !== 'string' || !/^[0-9a-f]{64}$/.test(tx)) throw Error('TRANSACTION')
      p.set('tx',tx)
    }
  }
  return origins[site]+'/#wallet?'+p
}

// Reconstruct an allowlisted snapshot for both vault and RPC. No accessors,
// inherited properties or extra fields, even if they would disappear in JSON.
export function seedPayload(actor,input) {
  if (!wallet(actor) || !input || Object.getPrototypeOf(input) !== Object.prototype) return null
  const kind = Object.getOwnPropertyDescriptor(input,'kind')?.value
  if (!seedKinds.includes(kind)) return null
  const keys = ['chainId','kind','name','nonce']
  if (kind === 'seedClaim') keys.push('priceWEE')
  if (kind === 'seedTransfer') keys.push('recipient')
  if (Reflect.ownKeys(input).length !== keys.length ||
      !keys.every(key=>Object.hasOwn(Object.getOwnPropertyDescriptor(input,key) ?? {},'value'))) return null
  const {chainId,nonce,name} = input
  if (chainId !== 'kiwi-devnet-1' || !Number.isSafeInteger(nonce) || nonce < 0 || !seedName(name)) return null
  const body = {chainId,nonce,name,kind}
  if (kind === 'seedClaim') {
    if (input.priceWEE !== seedPrice) return null
    body.priceWEE = seedPrice
  }
  if (kind === 'seedTransfer') {
    if (!wallet(input.recipient) || input.recipient === actor) return null
    body.recipient = input.recipient
  }
  return body
}

export function prepareSeed(request,account,registry) {
  const {name,op,recipient} = request
  const body = {chainId:'kiwi-devnet-1',nonce:account.nonce,name,kind:op}
  if (op === 'seedClaim') {
    if (registry) throw Error('SEED_TAKEN')
    body.priceWEE = seedPrice
  } else {
    if (!registry || registry.owner !== account.address) throw Error('SEED_OWNER')
    if (op === 'seedPrimary' && registry.primary) throw Error('SEED_PRIMARY')
    if (op === 'seedTransfer') {
      if (recipient === account.address) throw Error('RECIPIENT')
      body.recipient = recipient
    }
  }
  if (account.balanceWEE < (body.priceWEE || 0)+seedFee) throw Error('FUNDS')
  if (!seedPayload(account.address,body)) throw Error('TRANSACTION')
  return body
}
