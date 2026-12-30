import {actions,paymentOrder,transferExtras} from './actions.js'
import {seedPayload,seedKinds} from './seeds.js'
// Device-local Kiwi Devnet wallet. No network, UI or storage fallback.
const chainId = 'kiwi-devnet-1'
const header = Object.freeze({
  format: 'kiwi-wallet', version: 1, chainId,
  kdf: 'PBKDF2-SHA256', iterations: 600_000, cipher: 'AES-256-GCM'
})
const utf8 = new TextEncoder()
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, '0')).join('')
const b64 = data => btoa(String.fromCharCode(...new Uint8Array(data)))
const random = size => crypto.getRandomValues(new Uint8Array(size))
const isAddress = address => typeof address === 'string' && /^kc[0-9a-f]{64}$/.test(address)
const plain = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype
const exact = (obj, fields) => plain(obj) && Reflect.ownKeys(obj).length === fields.length &&
  fields.every(k => Object.hasOwn(Object.getOwnPropertyDescriptor(obj, k) ?? {}, 'value'))
export const canonical = v => Array.isArray(v)
  ? '[' + v.map(canonical).join(',') + ']'
  : plain(v)
    ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}'
    : JSON.stringify(v)

class VaultError extends Error {
  constructor(code) { super(code); this.code = code }
}
function check(condition, code) {
  if (!condition) throw new VaultError(code)
}

function validateName(value) {
  check(typeof value === 'string', 'NAME')
  const name = value.trim()
  check(name.length > 0 && name.length <= 40 &&
    !/[\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(name), 'NAME')
  return name
}
function validatePassword(password) {
  check(typeof password === 'string' && password.length >= 12 && password.length <= 256 &&
    !/^\s*$|\p{Cs}/u.test(password), 'PASSWORD')
}
function decode(s, min, max = min) {
  check(typeof s === 'string' && s.length <= Math.ceil(max / 3) * 4, 'BACKUP')
  const bytes = Uint8Array.from(atob(s), c => c.charCodeAt(0))
  check(bytes.length >= min && bytes.length <= max && b64(bytes) === s, 'BACKUP')
  return bytes
}

// Snapshot the allowlisted transaction shapes before any await. The
// signature is over exactly the body returned, independent of later UI edits.
function transaction(address, input) {
  const err = 'TRANSACTION'
  check(plain(input), err)
  const base = ['chainId', 'kind', 'nonce']
  const action = Object.getOwnPropertyDescriptor(input, 'kind')?.value
  if (seedKinds.includes(action)) {
    const payload = seedPayload(address,input)
    check(payload, err)
    return payload
  }
  const network=Object.getOwnPropertyDescriptor(input,'chainId')?.value
  const sequence=Object.getOwnPropertyDescriptor(input,'nonce')?.value
  check((network===chainId||network==='kiwi-testnet-1')&&Number.isSafeInteger(sequence)&&sequence>=0,err)
  if(actions.includes(action)){
    try{return paymentOrder(address,input).body}
    catch{throw new VaultError(err)}
  }
  const stake = ['bond','unbond','allow','pipVote'].includes(action)
  if(stake){
    const extra=action==='pipVote'?['ref']:action==='allow'?['owner','amount']:['amount']
    check(exact(input,[...base,...extra]),err)
    if(action==='pipVote')check(typeof input.ref==='string'&&/^[a-f0-9]{64}$/.test(input.ref),err)
    else {
      check(Number.isSafeInteger(input.amount)&&input.amount>=(action==='allow'?0:1)&&input.amount<=1_000_000_000_000,err)
      if(action==='allow')check(isAddress(input.owner)&&input.owner!==address&&input.owner!=='kc'+'0'.repeat(64),err)
    }
    return {...input}
  }
  const fund = action === 'fund'
  let extras
  try{extras=transferExtras(input)}catch{throw new VaultError(err)}
  check(exact(input, fund ? base : [...base, 'operation', 'version', 'args', 'recipient',...Object.keys(extras)]), err)
  const {kind, nonce} = input
  if (fund) {
    check(kind === 'fund', err)
    return {chainId:network, kind, nonce}
  }
  const {operation, version, args, recipient} = input
  check(kind === 'call' && operation === 'transfer' && Number.isSafeInteger(version) && version > 0, err)
  check(Array.isArray(args) && args.length === 1 && Reflect.ownKeys(args).length === 2, err)
  const amount = Object.getOwnPropertyDescriptor(args, '0')?.value
  check(Number.isSafeInteger(amount) && amount > 0 && amount <= 1_000_000_000_000, err)
  check((recipient === 'kc:treasury' || isAddress(recipient)) && recipient !== address, err)
  return {chainId:network, kind, nonce, operation, version, args: [amount], recipient, ...extras}
}

let session = null
let epoch = 0
let queue = Promise.resolve()
const writes = new Set()

function lock() {
  epoch++
  session = null
  for (const tx of writes) {
    try { tx.abort() } catch { /* Already committed. */ }
  }
}

function serial(work) {
  const request = epoch
  const guard = () => check(epoch === request, 'LOCKED')
  async function run() {
    guard()
    try {
      check(globalThis.crypto?.subtle && globalThis.crypto?.getRandomValues, 'UNSUPPORTED')
      const result = await work(guard)
      guard()
      return result
    } catch (error) {
      guard()
      if (error instanceof VaultError) throw error
      throw new VaultError('UNSUPPORTED')
    }
  }
  const task = queue.then(run)
  queue = task.catch(() => {})
  return task
}

// Transactions only contain IndexedDB requests. The compare and put execute
// together, even across tabs. The entire previous encrypted blob is the token.
async function storage(guard, change) {
  let db
  try {
    db = await new Promise((resolve, reject) => {
      const open = indexedDB.open('kiwi-wallet-' + chainId, 1)
      let blocked = false
      open.onupgradeneeded = () => open.result.createObjectStore('vault')
      open.onerror = () => reject(open.error)
      open.onblocked = () => { blocked = true; reject(new VaultError('STORAGE')) }
      open.onsuccess = () => blocked ? open.result.close() : resolve(open.result)
    })
    guard()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('vault', change ? 'readwrite' : 'readonly')
      if (change) writes.add(tx)
      let value, conflict
      tx.oncomplete = () => { writes.delete(tx); resolve(value) }
      tx.onabort = () => { writes.delete(tx); reject(conflict || tx.error) }
      const store = tx.objectStore('vault')
      const get = store.get('encrypted')
      get.onsuccess = () => {
        value = get.result
        if (!change) return
        try {
          guard()
          check(value === change.before, change.before === undefined ? 'EXISTS' : 'CONFLICT')
          store.put(change.after, 'encrypted')
        } catch (error) {
          conflict = error
          tx.abort()
        }
      }
    })
  } catch (error) {
    guard()
    if (error instanceof VaultError) throw error
    throw new VaultError('STORAGE')
  } finally { db?.close() }
}

async function derive(password, salt) {
  const bytes = utf8.encode(password)
  try {
    const passwordKey = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveKey'])
    return await crypto.subtle.deriveKey({
      name: 'PBKDF2', hash: 'SHA-256', iterations: header.iterations, salt
    }, passwordKey, {name: 'AES-GCM', length: 256}, false,
    ['encrypt', 'decrypt', 'wrapKey', 'unwrapKey'])
  } finally { bytes.fill(0) }
}

function mode(salt, iv, role) {
  return {
    name: 'AES-GCM', tagLength: 128, iv,
    additionalData: utf8.encode(canonical({...header, salt, role}))
  }
}

async function signingKey(state, item) {
  const {salt, key} = state
  return crypto.subtle.unwrapKey('pkcs8', decode(item.wrapped, 48, 256), key,
    mode(salt, decode(item.iv, 12), item.address), 'Ed25519', false, ['sign'])
}

async function newAccount(state, name) {
  // Extractability is required only inside wrapKey. No raw private bytes
  // cross the WebCrypto boundary. Retain only the nonextractable signer.
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])
  const address = 'kc' + hex(await crypto.subtle.exportKey('raw', pair.publicKey))
  const iv = random(12)
  const wrapped = await crypto.subtle.wrapKey('pkcs8', pair.privateKey, state.key,
    mode(state.salt, iv, address))
  const item = {address, name, iv: b64(iv), wrapped: b64(wrapped)}
  return {...item, signer: await signingKey(state, item)}
}

async function encrypt(state) {
  const iv = random(12)
  const records = state.accounts.map(({address, name, iv, wrapped}) => ({address, name, iv, wrapped}))
  const bytes = utf8.encode(JSON.stringify(records))
  try {
    const encrypted = await crypto.subtle.encrypt(mode(state.salt, iv, 'accounts'), state.key, bytes)
    return JSON.stringify({...header, salt: state.salt, iv: b64(iv), data: b64(encrypted)})
  } finally { bytes.fill(0) }
}

function unpack(text) {
  try {
    check(typeof text === 'string' && text.length <= 65536, 'BACKUP')
    const record = JSON.parse(text)
    check(exact(record, [...Object.keys(header), 'salt', 'iv', 'data']) &&
      Object.entries(header).every(([k, v]) => record[k] === v), 'BACKUP')
    return {salt: decode(record.salt, 16), iv: decode(record.iv, 12), data: decode(record.data, 17, 32768)}
  } catch { throw new VaultError('BACKUP') }
}

async function decrypt(text, password, guard) {
  const record = unpack(text)
  const key = await derive(password, record.salt)
  guard()
  const state = {key, salt: b64(record.salt), accounts: [], text}
  let bytes
  try {
    bytes = new Uint8Array(await crypto.subtle.decrypt(mode(state.salt, record.iv, 'accounts'), key, record.data))
  } catch { throw new VaultError('DECRYPT') }
  try {
    const records = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes))
    check(Array.isArray(records) && records.length > 0 && records.length <= 32, 'BACKUP')
    const challenge = random(32)
    for (const item of records) {
      guard()
      check(exact(item, ['name','address','wrapped','iv']) && isAddress(item.address) &&
        validateName(item.name) === item.name && !state.accounts.some(a => a.address === item.address), 'BACKUP')
      const signer = await signingKey(state, item)
      const pub = Uint8Array.from(item.address.slice(2).match(/../g), v => parseInt(v, 16))
      const verify = await crypto.subtle.importKey('raw', pub, 'Ed25519', false, ['verify'])
      const proof = await crypto.subtle.sign('Ed25519', signer, challenge)
      check(await crypto.subtle.verify('Ed25519', verify, proof, challenge), 'BACKUP')
      state.accounts.push({...item, signer})
    }
    return state
  } catch (error) {
    guard()
    throw new VaultError(error?.name === 'NotSupportedError' ? 'UNSUPPORTED' : 'BACKUP')
  } finally { bytes.fill(0) }
}

function unlocked() {
  check(session, 'LOCKED')
  return session
}
async function fresh(state, guard) {
  const stored = await storage(guard)
  guard()
  check(state.text === stored, 'CONFLICT')
}
async function save(guard, state, before) {
  const after = await encrypt(state)
  guard()
  await storage(guard, {before, after})
  guard()
  session = {...state, text: after}
}

export const vault = Object.freeze({
  lock,
  list() {
    return session ? session.accounts.map(({address,name}) => ({address,name})) : []
  },
  exists() {
    return serial(async guard => (await storage(guard)) !== undefined)
  },
  create(password, name) {
    return serial(async guard => {
      validatePassword(password)
      name = validateName(name)
      check(await storage(guard) === undefined, 'EXISTS')
      const salt = random(16)
      const key = await derive(password, salt)
      guard()
      const state = {key, salt: b64(salt), accounts: []}
      const item = await newAccount(state, name)
      state.accounts.push(item)
      await save(guard, state, undefined)
      return item.address
    })
  },
  unlock(password) {
    return serial(async guard => {
      validatePassword(password)
      const text = await storage(guard)
      check(text !== undefined, 'EMPTY')
      const state = await decrypt(text, password, guard)
      await fresh(state, guard)
      session = state
    })
  },
  add(name) {
    return serial(async guard => {
      const state = unlocked()
      check(state.accounts.length < 32, 'LIMIT')
      const item = await newAccount(state, validateName(name))
      await save(guard, {...state, accounts: [...state.accounts, item]}, state.text)
      return item.address
    })
  },
  rename(address, name) {
    return serial(async guard => {
      const state = unlocked()
      check(state.accounts.some(item => item.address === address), 'ACCOUNT')
      name = validateName(name)
      const accounts = state.accounts.map(item => item.address === address ? {...item, name} : item)
      await save(guard, {...state, accounts}, state.text)
    })
  },
  backup() {
    return serial(async guard => {
      const state = unlocked()
      await fresh(state, guard)
      return state.text
    })
  },
  restore(jsonString, password) {
    return serial(async guard => {
      validatePassword(password)
      check(await storage(guard) === undefined, 'EXISTS')
      const state = await decrypt(jsonString, password, guard)
      await save(guard, state, undefined)
    })
  },
  async sign(address, body) {
    const payload = transaction(address, body)
    return serial(async guard => {
      const state = unlocked()
      const account = state.accounts.find(item => item.address === address)
      check(account, 'ACCOUNT')
      await fresh(state, guard)
      const signature = await crypto.subtle.sign('Ed25519', account.signer, utf8.encode(canonical(payload)))
      guard()
      return {body: payload, publicKey: address.slice(2), signature: hex(signature)}
    })
  }
})
