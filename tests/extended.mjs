import {checkReview} from './check-review.js'
// End-to-end Wallet forms, local WebCrypto signatures, RPC and SQLite.
// No request leaves this process, no persistent account or public transaction.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,cpSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {vault} from '../dist/v24/vault.js'
import {snapshot,submit,previewAction,readObject} from '../dist/v24/rpc.js'
import {transferTerms} from '../dist/v24/actions.js'
import {orderFromForm} from '../dist/v24/forms.js'

const root=process.env.KIWI_TEST_COPY
const chainId='kiwi-devnet-1'

// This sequential test uses one encrypted IndexedDB record in memory.
function memoryStore(){
 let record
 return {open(){
   const opening={result:{close(){},transaction(){
     let aborted=false,pending,read
     const tx={abort(){aborted=true},objectStore(){return {
       get(){return read={result:record}},
       put(value){pending=value}
     }}}
     queueMicrotask(()=>{
       read.onsuccess()
       if(aborted)return tx.onabort()
       if(pending!==undefined)record=pending
       tx.oncomplete()
     })
     return tx
   }}}
   queueMicrotask(()=>opening.onsuccess())
   return opening
 }}
}

test('Wallet extended operations, live object state, accounting and authority checks',{
 skip:!root&&'Run npm run test:full with the verified Devnet kit'
},async t=>{
 const temp=mkdtempSync(join(tmpdir(),'kiwi-wallet-extended-'))
 t.after(()=>rmSync(temp,{recursive:true,force:true}))
 cpSync(join(root,'worker'),temp,{recursive:true})
 // Use the current action set from block one in this test copy only.
 const file=join(temp,'upgrade.mjs')
 writeFileSync(file,readFileSync(file,'utf8').replace(/('kiwi-devnet-1':)\d+/,"'kiwi-devnet-1':1"))
 const {devnetRequest}=await import(pathToFileURL(join(temp,'devnet.mjs')))
 const {open}=await import(pathToFileURL(join(root,'devnet/sqlite.mjs')))
 const db=open(':memory:')
 const original=globalThis.indexedDB
 globalThis.indexedDB=memoryStore()
 t.after(()=>{
   vault.lock()
   if(original===undefined)delete globalThis.indexedDB
   else globalThis.indexedDB=original
   db.close()
 })
 let now=Date.now(),writes=0
 t.mock.method(Date,'now',()=>now)
 t.mock.method(globalThis,'fetch',(url,opt)=>{
   const request=new Request(url,opt)
   if(request.method==='POST'&&new URL(url).pathname==='/api/devnet/tx')writes++
   return devnetRequest(request,db,chainId,undefined,{chainId:'local-fixture'})
 })
 const password=crypto.randomUUID()
 const a=await vault.create(password,'A'),b=await vault.add('B'),c=await vault.add('C')
 for(const user of [a,b,c])await submit(await vault.sign(user,{chainId,kind:'fund',nonce:0}))
 const get=address=>snapshot(address,{withBalances:true,withAssets:true})
 async function page(address,at){
   const {height,head}=at??await get(address)
   const r=await fetch('https://scan.kiwinetwork.org/api/devnet/portfolio?address='+address+'&height='+height)
   const data=await r.json()
   assert.equal(r.status,200,JSON.stringify(data.error))
   assert.deepEqual([data.chainId,data.address,data.height,data.head],[chainId,address,height,head])
   assert.equal(data.nextBefore,null)
   assert.equal(new Set(data.items.map(x=>x.ref)).size,data.items.length)
   return data.items
 }
 async function view(user,ref,at){
   const item=(await page(user,at)).find(o=>o.ref===ref)
   assert.ok(item,'Missing portfolio entry '+ref)
   return item
 }
 async function perform(user,kind,fields){
   const state=await get(user), form=new FormData()
   for(const [key,value] of Object.entries(fields))form.append(key,value)
   const version=kind==='join'?(await readObject(state,fields.ref,'join')).version:undefined
   const body=orderFromForm(state,kind,form,version)
   const q=checkReview(await previewAction(state,body))
   const tx=await vault.sign(user,q.body)
   const {event,account,hash}=await submit(tx,{expectedHead:state.head,expectedHeight:state.height+1,
     expectedFee:q.fee,expectedBonus:q.bonus,expectedBalance:q.balance,expectedAction:q.order})
   const refreshed=await get(user)
   assert.equal(refreshed.head,hash)
   assert.equal(refreshed.blocks[0].event.id,event.id)
   assert.deepEqual(refreshed.account,account)
   return event
 }

 const future=seconds=>new Date(now+seconds*1000).toISOString()
 const liquid=async who=>(await get(who)).account.balanceWEE
 async function rejected(user,kind,fields){
   const before=writes
   await assert.rejects(perform(user,kind,fields))
   assert.equal(writes,before,'Should have been rejected before submitting '+kind)
 }
 await t.test('Stream collection and cancellation reconcile fractional vesting exactly',async()=>{
   const beforeA=await liquid(a),beforeB=await liquid(b)
   const {id:ref}=await perform(a,'stream',{peer:b,units:'10.000003',start:future(60),end:future(300)})
   const first=(await view(b,ref)).object
   assert.equal(first.type,'stream')
   assert.equal(first.total,10_000_003)
   await rejected(b,'collect',{ref})
   now+=120_000
   assert.equal((await perform(b,'collect',{ref})).amount,2_500_000)
   assert.equal((await view(a,ref)).object.claimed,2_500_000)
   now+=120_000
   const cancel=await perform(a,'cancel',{ref})
   assert.equal(cancel.vestedWEE,5_000_002)
   assert.equal(cancel.amount,2_500_001)
   const ended=(await view(b,ref)).object
   assert.deepEqual([ended.claimed,ended.returned,ended.closed],[7_500_002,2_500_001,true])
   assert.equal(beforeA-await liquid(a),7_500_002+2*65)
   assert.equal(await liquid(b)-beforeB,7_500_002-65)
   await rejected(b,'collect',{ref})
 })
 await t.test('Campaign completion and refund both settle the full reserve exactly once',async()=>{
   const {id:ref}=await perform(a,'campaign',{goal:'6.25',until:future(900)})
   await perform(b,'pledge',{ref,units:'5'})
   assert.equal((await view(a,ref)).object.raised,5_000_000)
   await rejected(a,'settleCampaign',{ref})
   await rejected(c,'pledge',{ref,units:'1.250001'})
   await perform(c,'pledge',{ref,units:'1.25'})
   const before=await liquid(a)
   const win=await perform(a,'settleCampaign',{ref})
   assert.equal(win.success,true)
   assert.equal(win.amount,6_250_000)
   assert.equal(await liquid(a)-before,6_250_000-65)
   assert.equal((await view(b,ref)).object.closed,true)
   await rejected(a,'settleCampaign',{ref})
   const lost=(await perform(a,'campaign',{goal:'5',until:future(120)})).id
   const beforeB=await liquid(b),beforeC=await liquid(c)
   await perform(b,'pledge',{ref:lost,units:'1'})
   await perform(c,'pledge',{ref:lost,units:'2'})
   now+=121_000
   await rejected(b,'pledge',{ref:lost,units:'2'})
   const settlement=await perform(a,'settleCampaign',{ref:lost})
   assert.equal(settlement.success,false)
   assert.equal(settlement.amount,3_000_000)
   assert.equal(await liquid(b),beforeB-65)
   assert.equal(await liquid(c),beforeC-65)
 })
 await t.test('Escrow distinguishes release to the beneficiary and return to the sender',async()=>{
   const open=()=>perform(a,'escrow',{peer:b,second:c,units:'4',until:future(180)})
   const {id:ref}=await open()
   assert.equal((await view(c,ref)).object.arbiter,c)
   await rejected(b,'resolve',{ref,release:'yes'})
   await rejected(a,'resolve',{ref,release:'no'})
   const beforeB=await liquid(b)
   const released=await perform(c,'resolve',{ref,release:'yes'})
   assert.equal(released.to,b)
   assert.equal(await liquid(b)-beforeB,4_000_000)
   assert.equal((await view(a,ref)).object.released,true)
   const second=await open()
   const beforeA=await liquid(a)
   const returned=await perform(b,'resolve',{ref:second.id,release:'no'})
   assert.equal(returned.to,a)
   assert.equal(await liquid(a)-beforeA,4_000_000)
   assert.equal((await view(c,second.id)).object.released,false)
   const timeout=await open()
   now+=181_000
   await rejected(c,'resolve',{ref:timeout.id,release:'yes'})
   const again=await liquid(a)
   assert.equal((await perform(a,'resolve',{ref:timeout.id,release:'no'})).to,a)
   assert.equal(await liquid(a)-again,4_000_000-65)
 })
 await t.test('Partial invoice payment, quota and issuer cancellation',async()=>{
   const {id:ref}=await perform(a,'bill',{reference:'Dossier-4',units:'7.25',until:future(600)})
   const bill=(await view(a,ref)).object
   assert.equal(bill.reference,'Dossier-4')
   assert.deepEqual(bill.remaining,[7_250_000,0])
   const available=await liquid(a)
   const paid=await perform(b,'invoicePay',{ref,units:'2.25'})
   assert.equal(paid.to,a)
   assert.equal(paid.office,0)
   assert.equal(await liquid(a)-available,2_250_000)
   assert.deepEqual((await view(a,ref)).object.remaining,[5_000_000,0])
   await rejected(c,'invoicePay',{ref,units:'5.000001'})
   await rejected(b,'billCancel',{ref})
   await perform(a,'billCancel',{ref})
   assert.equal((await view(a,ref)).object.closed,true)
   await rejected(b,'invoicePay',{ref,units:'1'})
 })
 await t.test('Join balances odd shares without paying the merchant twice',async()=>{
   const {id:ref}=await perform(a,'joinOpen',{peer:c,units:'4.000001'})
   const beforeA=await liquid(a),beforeC=await liquid(c)
   await rejected(c,'join',{ref})
   const joined=await perform(b,'join',{ref})
   assert.deepEqual(joined.shares,[2_000_001,2_000_000])
   assert.deepEqual(joined.refunds,[2_000_000])
   assert.equal(await liquid(a)-beforeA,2_000_000)
   assert.equal(await liquid(c),beforeC)
   const entry=(await view(a,ref)).object
   assert.equal(entry.version,1)
   assert.deepEqual(entry.participants,[a,b])
   await rejected(b,'join',{ref})
 })
 await t.test('Only the original sender may share a receipt and shared payments cannot be refunded',async()=>{
   const state=await get(a),quote=state.transfer
   const body={chainId,kind:'call',operation:'transfer',nonce:state.account.nonce,version:quote.version,
     recipient:c,args:[3_000_000],...transferTerms('Repas',quote.feeWEE)}
   const {event:{id:ref}}=await submit(await vault.sign(a,body),{expectedHead:state.head,
     expectedHeight:state.height+1,expectedFee:quote.feeWEE,expectedBonus:quote.rewardWEE})
   await rejected(c,'shareReceipt',{ref})
   const s=await perform(a,'shareReceipt',{ref})
   assert.equal(s.receipt,ref)
   assert.equal(s.total,3_000_000)
   assert.equal((await view(a,s.id)).object.receipt,ref)
   await rejected(a,'shareReceipt',{ref})
   await rejected(c,'refund',{ref,units:'1'})
   assert.equal((await perform(b,'join',{ref:s.id})).amount,1_500_000)
 })
 await t.test('Oracle value and expiry can be updated by its owner only',async()=>{
   const {id:ref}=await perform(a,'oracleCreate',{label:'Température',number:'13',until:future(600)})
   const source=(await view(a,ref)).object
   assert.deepEqual([source.label,source.version,source.value],['Température',1,13])
   await rejected(b,'oracleUpdate',{ref,number:'14',until:future(900)})
   await perform(a,'oracleUpdate',{ref,number:'0',until:future(900)})
   const updated=(await view(a,ref)).object
   assert.deepEqual([updated.version,updated.value,updated.until],[2,0,now+900_000])
   await rejected(a,'oracleUpdate',{ref,number:'1',until:future(-60)})
 })
})
