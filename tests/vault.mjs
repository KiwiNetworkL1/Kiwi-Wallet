// node --test tests/vault.mjs (Node 24, no dependencies)
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {splitProgram,pairPolicy} from '../dist/v24/actions.js'
import {vault,canonical} from '../dist/v24/vault.js'

const second = (await import('../dist/v24/vault.js?second-tab')).vault
const password = 'kiwi test password! 987'
const addressPattern = /^kc[0-9a-f]{64}$/
const chainId = 'kiwi-devnet-1'
const fund = {chainId,kind:'fund',nonce:0}
const rejects = (promise, code) => assert.rejects(promise, {code, message:code})

// Node has native WebCrypto but no IndexedDB. This test double serializes
// transactions, commits put() only on completion, and permits explicit abort.
function database() {
  let committed, transactions = Promise.resolve()
  const storage = {
    failNext: false,
    read: () => committed,
    clear: () => { committed = undefined },
    open() {
      const opening = {
        result:{
          close(){},
          transaction(name, mode) {
            assert.equal(name,'vault')
            let aborted = false, callback, pending
            const tx = {
              abort() { aborted = true },
              objectStore() {
                return {
                  get(key) {
                    assert.equal(key,'encrypted')
                    callback = {}
                    return callback
                  },
                  put(value,key) {
                    assert.equal(mode,'readwrite')
                    assert.equal(key,'encrypted')
                    assert.equal(typeof value,'string')
                    pending = value
                    if (storage.failNext) {
                      storage.failNext = false
                      tx.error = Error('QuotaExceededError')
                      tx.abort()
                    }
                  }
                }
              }
            }
            transactions = transactions.then(() => {
              if (!aborted) {
                callback.result = committed
                callback.onsuccess()
              }
              if (aborted) return tx.onabort()
              if (pending !== undefined) committed = pending
              tx.oncomplete()
            })
            return tx
          }
        }
      }
      queueMicrotask(() => opening.onsuccess())
      return opening
    }
  }
  return storage
}

async function verify(envelope, expected, address) {
  const {body, publicKey, signature} = envelope
  assert.deepEqual(Object.keys(envelope).sort(), ['body','publicKey','signature'])
  assert.match(signature, /^[a-f0-9]{128}$/)
  assert.equal('kc'+publicKey, address)
  assert.deepEqual(body, JSON.parse(expected))
  const key = await crypto.subtle.importKey('raw', Buffer.from(publicKey,'hex'),'Ed25519',false,['verify'])
  assert(await crypto.subtle.verify('Ed25519',key,Buffer.from(signature,'hex'),new TextEncoder().encode(expected)))
}

test('Devnet vault, real WebCrypto and serialized database access', async t => {
  const db = database()
  globalThis.indexedDB = db
  globalThis.fetch = () => assert.fail('Unexpected network request')
  let a, b, backup
  await t.test('empty, password and name validation',async()=>{
    assert.equal(await vault.exists(), false)
    assert.deepEqual(vault.list(), [])
    await rejects(vault.unlock(password), 'EMPTY')
    await rejects(vault.add('B'), 'LOCKED')
    await rejects(vault.backup(), 'LOCKED')
    for (const bad of ['', 'short', ' '.repeat(12), 'x'.repeat(257), password+'\ud800']) {
      await rejects(vault.create(bad,'A'), 'PASSWORD')
    }
    for (const bad of ['', '  ', 'a\u202eb', 'a'.repeat(41)]) {
      await rejects(vault.create(password,bad), 'NAME')
    }
    assert.equal(db.read(),undefined)
  })
  await t.test('encrypted persistence, list copies, ordered updates', async()=>{
    a = await vault.create(password,'  Alice privée  ')
    assert.match(a,addressPattern)
    assert.equal(await vault.exists(),true)
    const first = JSON.parse(db.read())
    assert.equal(first.iterations,600000)
    assert.equal(first.cipher,'AES-256-GCM')
    assert.equal(Buffer.from(first.iv,'base64').length,12)
    assert.equal(Buffer.from(first.salt,'base64').length,16)
    assert.deepEqual(vault.list(),[{name:'Alice privée',address:a}])
    const copy=vault.list()
    copy[0].name='Changed'
    assert.equal(vault.list()[0].name,'Alice privée')
    await rejects(second.create(password,'Other'),'EXISTS')
    ;[b] = await Promise.all([vault.add('Bob privé'),vault.rename(a,'Alice 2')])
    assert.match(b,addressPattern)
    assert.notEqual(a,b)
    assert.deepEqual(vault.list(),[{name:'Alice 2',address:a},{name:'Bob privé',address:b}])
    backup = await vault.backup()
    assert.equal(backup,db.read())
    assert.notEqual(JSON.parse(backup).iv,first.iv)
    for (const secret of [a,b,password,'Alice','Bob','signer','privateKey']) assert(!backup.includes(secret))
    await rejects(vault.rename('unknown','new'),'ACCOUNT')
    await rejects(vault.restore(backup,password),'EXISTS')
    db.failNext = true
    await rejects(vault.rename(b,'lost change'),'STORAGE')
    assert.equal(await vault.backup(),backup)
    assert.equal(vault.list()[1].name,'Bob privé')
  })
  await t.test('lock clears session, cancels pending unlock, wrong password fails',async()=>{
    vault.lock()
    assert.deepEqual(vault.list(),[])
    await rejects(vault.sign(a,fund),'LOCKED')
    const unlocking = vault.unlock(password)
    await new Promise(resolve=>setImmediate(resolve))
    vault.lock()
    await rejects(unlocking,'LOCKED')
    await rejects(vault.unlock(password+'x'),'DECRYPT')
    assert.deepEqual(vault.list(),[])
    await vault.unlock(password)
    assert.equal(vault.list()[1].address,b)
  })
  await t.test('canonical Ed25519 signatures, immutable transaction snapshot',async()=>{
    const sign = crypto.subtle.sign.bind(crypto.subtle)
    t.mock.method(crypto.subtle,'sign', (algorithm,key,data) => {
      assert.equal(key.extractable,false)
      return sign(algorithm,key,data)
    })
    await verify(await vault.sign(a,fund),'{"chainId":"kiwi-devnet-1","kind":"fund","nonce":0}',a)
    const call = {kind:'call',operation:'transfer',args:[1234],recipient:a,version:2,nonce:17,chainId}
    const signed = vault.sign(b,call)
    call.args[0] = 9000
    call.recipient = 'kc:treasury'
    await verify(await signed,`{"args":[1234],"chainId":"kiwi-devnet-1","kind":"call","nonce":17,"operation":"transfer","recipient":"${a}","version":2}`,b)
    await rejects(vault.sign('unknown',fund),'ACCOUNT')
    const bad = [
      {chainId:'kiwi-devnet-2'}, {kind:'proposal'}, {nonce:-1}, {nonce:'0'},
      {nonce:0.1}, {nonce:Number.MAX_SAFE_INTEGER+1}, {version:0}, {recipient:b},
      {recipient:null}, {recipient:'kc:wrong'}, {recipient:undefined}, {operation:'sap'},
      {args:[0]}, {args:[-1]}, {args:[1.5]}, {args:[1,2]}, {args:['1']},
      {args:[1000000000001]}, {unexpected:true}, {actor:b}
    ]
    for (const fields of bad) await rejects(vault.sign(b,{...call,...fields}),'TRANSACTION')
    await rejects(vault.sign(a,{...fund,amount:42}),'TRANSACTION')
    await rejects(vault.sign(a,null),'TRANSACTION')
  })
  await t.test('staking signatures bind both network IDs, operation and amount without migrating the vault',async()=>{
    for(const network of [chainId,'kiwi-testnet-1']){
      for(const data of [{kind:'fund'},{kind:'bond',amount:25},{kind:'unbond',amount:1},
        {kind:'allow',owner:b,amount:10},{kind:'allow',owner:b,amount:0},{kind:'pipVote',ref:'f'.repeat(64)},
        {kind:'call',operation:'transfer',version:1,args:[55],recipient:b}]){
        const body={chainId:network,nonce:1,...data}
        const expected=JSON.stringify(body,Object.keys(body).sort())
        const signed=vault.sign(a,body)
        body.chainId='kiwi-mainnet-1'
        await verify(await signed,expected,a)
      }
    }
    for(const patch of [{chainId:'kiwi-mainnet-1'},{nonce:-1},{amount:-1},{amount:0},{amount:1.5},
      {amount:'1'},{owner:b},{amount:1_000_000_000_001},{fee:0},{kind:'allow',owner:a}]){
      await rejects(vault.sign(a,{chainId,kind:'bond',nonce:5,amount:1,...patch}),'TRANSACTION')
    }
    await rejects(vault.sign(a,{chainId:'kiwi-testnet-1',kind:'seedClaim',name:'bob',priceWEE:1_000_000,nonce:1}),'TRANSACTION')
    assert.equal(await vault.backup(),backup)
  })
  await t.test('v2 signatures preserve nested payloads and reject extra permissions',async()=>{
    const ref='7'.repeat(64),c='kc'+'9'.repeat(64)
    const common={chainId,nonce:10,validUntil:Date.now()+900000,maxFeeWEE:65}
    for(const op of [
     {kind:'call',operation:'transfer',recipient:b,args:[100],version:1,memo:'Repas',maxFeeWEE:97},
     {kind:'bundle',actions:[{kind:'pay',to:b,amount:1},{kind:'pay',to:c,amount:2}],maxFeeWEE:130},
     {kind:'assetCreate',amount:100,symbol:'EXM',decimals:2,cap:150,transferable:true},
     {kind:'assetSend',ref,amount:15,to:b},{kind:'refund',ref,amount:5},
     {kind:'schedule',start:Date.now()+600000,interval:0,count:1,amount:300,to:b},
     {kind:'cancel',ref},{kind:'collect',ref},
     {kind:'vaultCreate',policy:pairPolicy(a,b,2000),amount:1000},
     {kind:'vaultPropose',ref,change:{type:'payment',amount:12,to:c}},
     {kind:'vaultVote',ref},{kind:'vaultExecute',ref},
     {kind:'moduleCreate',name:'Split 50/50',public:true,program:splitProgram(b,c)},
     {kind:'moduleRun',ref,version:0,args:[100],spendLimit:100}
    ]){
      const body={...common,...op}
      const expected=canonical(body)
      const pending=vault.sign(a,body)
      if(body.policy)body.policy.owners[0]=c
      if(body.program)body.program[5][2]=c
      if(body.change)body.change.amount++
      if(body.actions)body.actions[0].amount++
      if(body.args)body.args[0]++
      await verify(await pending,expected,a)
      await rejects(vault.sign(a,{...body,arbitrary:'x'}),'TRANSACTION')
    }
  })
  await t.test('Seed signatures cover the exact name, action, actor, nonce and price or recipient',async()=>{
    const base={chainId,nonce:15,name:'alice-07'}
    for(const action of [{kind:'seedPrimary'},{kind:'seedClaim',priceWEE:1000000},{kind:'seedTransfer',recipient:b}]){
      const body={...base,...action}
      const expected=JSON.stringify(body,Object.keys(body).sort())
      const tx=vault.sign(a,body)
      body.name='bob'
      await verify(await tx,expected,a)
    }
    for(const action of [{kind:'seedPrimary',recipient:b},{kind:'seedClaim',priceWEE:0},
      {kind:'seedTransfer',recipient:a},{kind:'seedTransfer',recipient:'kc:treasury'},
      {kind:'seedTransfer',recipient:'kc'+'0'.repeat(64)},{kind:'seedPrimary',name:'Bob.kiwi'}]){
      await rejects(vault.sign(a,{...base,...action}),'TRANSACTION')
    }
  })
  await t.test('concurrent tabs cannot lose an account or overwrite a newer backup',async()=>{
    await second.unlock(password)
    const operations = await Promise.allSettled([vault.add('A3'),second.add('B3')])
    assert.equal(operations.filter(r=>r.status==='fulfilled').length,1)
    assert.equal(operations.find(r=>r.status==='rejected').reason.code,'CONFLICT')
    const stale = operations[0].status==='rejected'?vault:second
    await rejects(stale.backup(),'CONFLICT')
    await rejects(stale.sign(a,fund),'CONFLICT')
    await stale.unlock(password)
    assert.equal(stale.list().length,3)
    vault.lock()
    second.lock()
  })
  await t.test('empty-only restore authenticates ciphertext and rejects malformed parameters',async()=>{
    db.clear()
    await rejects(vault.restore('!',password),'BACKUP')
    const record = JSON.parse(backup)
    for(const override of [{version:9},{chainId:'unknown'},{iterations:1},{iv:''},{data:'?'}]) {
      await rejects(vault.restore(JSON.stringify({...record,...override}),password),'BACKUP')
    }
    const bytes=Buffer.from(record.data,'base64')
    bytes[0]^=1
    await rejects(vault.restore(JSON.stringify({...record,data:bytes.toString('base64')}),password),'DECRYPT')
    await rejects(vault.restore(backup,password+'bad'),'DECRYPT')
    assert.equal(await vault.exists(),false)
    await vault.restore(backup,password)
    assert.notEqual(db.read(),backup)
    assert.deepEqual(vault.list().map(x=>x.address),[a,b])
    await verify(await vault.sign(b,fund),'{"chainId":"kiwi-devnet-1","kind":"fund","nonce":0}',b)
    await rejects(second.restore(backup,password),'EXISTS')
    vault.lock()
    await vault.unlock(password)
    assert.equal(vault.list().length,2)
  })
})

test('A fresh instance restores an encrypted vault and signs at the next ledger nonce offline',async t=>{
  const original=globalThis.indexedDB
  t.after(()=>{globalThis.indexedDB=original})
  const first=(await import('../dist/v24/vault.js?initial-device')).vault
  const {snapshot}=await import('../dist/v24/rpc.js')
  const store=database()
  globalThis.indexedDB=store
  const sender=await first.create(password,'Initial')
  const recipient=await first.add('Bénéficiaire')
  const backup=await first.backup()
  const records=first.list()
  let nonce=7
  // Only this in-memory account represents the chain. The backup predates
  // the first payment, so recovery must read its next nonce from that account.
  const api=t.mock.method(globalThis,'fetch',async (url,options)=>{
    assert.equal(options.method,'GET')
    const tip={network:'Devnet',chainId,height:22,head:'9'.repeat(64)}
    if(url.endsWith('/api/devnet/accounts/'+sender+'?limit=25'))
      return Response.json({...tip,account:{address:sender,balanceWEE:1_000_000,nonce,funded:true},stake:null,reservedWEE:0,blocks:[]})
    assert.ok(url.endsWith('/api/compute/live?height=22&limit=1'))
    return Response.json({...tip,functions:[{id:'transfer',version:2,author:recipient,calls:1,referenceCost:8,cost:6}]})
  })
  async function signTransfer(instance,expectedNonce){
    const state=await snapshot(sender)
    assert.equal(state.account.nonce,expectedNonce)
    const body={kind:'call',operation:'transfer',chainId,version:state.transfer.version,nonce:state.account.nonce,recipient,args:[1200]}
    const tx=await instance.sign(sender,body)
    const expected=JSON.stringify(body,Object.keys(body).sort())
    await verify(tx,expected,sender)
    nonce++
  }
  await signTransfer(first,7)
  first.lock()
  globalThis.indexedDB=database()
  const fresh=(await import('../dist/v24/vault.js?fresh-device')).vault
  assert.equal(await fresh.exists(),false)
  await fresh.restore(backup,password)
  assert.notEqual(globalThis.indexedDB.read(),backup)
  assert.deepEqual(fresh.list(),records)
  await signTransfer(fresh,8)
  fresh.lock()
  assert.equal(store.read(),backup)
  assert.equal(api.mock.callCount(),4)
})
