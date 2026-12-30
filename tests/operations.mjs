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
import {snapshot,submit,previewAction,readObject,fetchPosition,portfolioAt} from '../dist/v24/rpc.js'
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

test('Wallet operations from signed forms to the views of co-owners and beneficiaries',{
 skip:!root&&'Run npm run test:full with the verified Devnet kit'
},async t=>{
 const temp=mkdtempSync(join(tmpdir(),'kiwi-wallet-ops-'))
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
 const get=address=>snapshot(address,{withBalances:true,withAssets:true,withPortfolio:true})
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
   for(const [key,value] of Object.entries(fields))for(const item of [].concat(value))form.append(key,item)
   const version=kind==='moduleRun'?(await readObject(state,fields.ref,'module')).version:undefined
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

 await t.test('A shared account appears for both owners, even without a new personal transaction',async()=>{
   const before=await get(b)
   const {id:ref}=await perform(a,'vaultCreate',{peer:b,units:'12',limit:'6'})
   const atCreation=await get(b)
   assert.deepEqual(atCreation.account,before.account)
   assert.ok(!atCreation.blocks.some(block=>block.event.id===ref))
   assert.ok(!(await page(c)).some(x=>x.ref===ref))
   const first=await view(b,ref,atCreation)
   assert.deepEqual((await portfolioAt(atCreation)).items,[first])
   assert.deepEqual(first.object.policy.owners,[a,b])
   assert.equal(first.balanceWEE,12_000_000)
   assert.deepEqual(await view(a,ref),first)
   const deposit=await perform(b,'vaultDeposit',{ref,units:'1.5'})
   assert.equal(deposit.amount,1_500_000)
   assert.equal((await view(a,ref)).balanceWEE,13_500_000)
   const {id}=await perform(a,'vaultPropose',{ref,peer:c,units:'2'})
   const pending=await get(b)
   const proposal=(await view(b,id,pending)).object
   assert.equal(proposal.vault,ref)
   assert.deepEqual(proposal.votes,[a])
   assert.deepEqual(proposal.change,{type:'payment',to:c,amount:2_000_000})
   const count=writes
   await assert.rejects(perform(a,'vaultVote',{ref:id}))
   await assert.rejects(perform(a,'vaultExecute',{ref:id}))
   assert.equal(writes,count,'Invalid reviews must not submit a transaction')
   await perform(b,'vaultVote',{ref:id})
   assert.deepEqual((await view(a,id)).object.votes,[a,b])
   const available=(await get(c)).account.balanceWEE
   await perform(a,'vaultExecute',{ref:id})
   assert.equal((await get(c)).account.balanceWEE-available,2_000_000)
   const log=(await fetchPosition(await get(b),ref,undefined,true)).activity.items
   assert.deepEqual(log.map(r=>r.kind),['vaultExecute','vaultVote','vaultPropose','vaultDeposit','vaultCreate'])
   assert.deepEqual(log.map(r=>r.actor),[a,b,a,b,a])
   for(const owner of [a,b]){
     assert.equal((await view(owner,id)).object.closed,true)
     assert.equal((await view(owner,ref)).balanceWEE,11_500_000)
   }
   assert.equal((await view(b,ref,atCreation)).balanceWEE,12_000_000)
   assert.deepEqual((await view(b,id,pending)).object,proposal)
   vault.lock()
   await vault.unlock(password)
   assert.equal((await view(b,ref)).balanceWEE,11_500_000)
 })
 await t.test('Clock is visible to the beneficiary before collection and after cancellation',async()=>{
   const {id:ref}=await perform(a,'schedule',{peer:b,units:'2',count:'3',minutes:'5',start:new Date(now+120000).toISOString()})
   const scheduled=(await view(b,ref)).object
   assert.deepEqual([scheduled.owner,scheduled.to,scheduled.total,scheduled.claimed],[a,b,6_000_000,0])
   const before=writes
   await assert.rejects(perform(b,'collect',{ref}),/NOT_DUE/)
   assert.equal(writes,before)
   now+=130000
   assert.equal((await perform(b,'collect',{ref})).amount,2_000_000)
   assert.equal((await view(a,ref)).object.claimed,2_000_000)
   now+=300000
   const cancelled=await perform(a,'cancel',{ref})
   assert.deepEqual([cancelled.amount,cancelled.vestedWEE],[2_000_000,2_000_000])
   const finished=(await view(b,ref)).object
   assert.deepEqual([finished.closed,finished.claimed,finished.returned],[true,4_000_000,2_000_000])
 })
 await t.test('Both beneficiaries discover the equal split and see the updated state',async()=>{
   const {id:ref}=await perform(a,'moduleCreate',{peer:b,second:c})
   const before=[]
   for(const user of [b,c]){
     assert.equal((await view(user,ref)).object.version,0)
     before.push((await get(user)).account.balanceWEE)
   }
   const paid=await perform(a,'moduleRun',{ref,units:'0.000101'})
   assert.deepEqual(paid.payments,[{to:b,amount:50},{to:c,amount:51}])
   for(const [i,user] of [b,c].entries()){
     assert.equal((await view(user,ref)).object.version,1)
     assert.equal((await get(user)).account.balanceWEE-before[i],50+i)
   }
 })
 await t.test('Asset issuance, transfer, burn and permanent seal never inflate the cap',async()=>{
   const {id:ref}=await perform(a,'assetCreate',{symbol:'EXM',decimals:'2',units:'20.50',cap:'30',transferable:'on'})
   await perform(a,'assetSend',{ref,peer:b,units:'1.05'})
   await perform(a,'assetMint',{ref,peer:b,units:'3.50'})
   const beforeBurn=await get(b)
   assert.equal(beforeBurn.assets.find(x=>x.ref===ref).balance,455)
   assert.equal((await view(b,ref,beforeBurn)).balance,455)
   await perform(b,'assetBurn',{ref,units:'1.25'})
   assert.equal((await view(b,ref)).balance,330)
   const asset=(await view(a,ref)).object
   const detail=await fetchPosition(await get(b),ref,undefined,true)
   assert.equal(detail.balance,330)
   assert.deepEqual(detail.activity.items.map(r=>r.kind),['assetBurn','assetMint','assetSend','assetCreate'])
   assert.deepEqual([asset.supply,asset.issued,asset.cap],[2275,2400,3000])
   const count=writes
   await assert.rejects(perform(a,'assetMint',{ref,peer:b,units:'6.01'}))
   await assert.rejects(perform(b,'assetSeal',{ref}))
   assert.equal(writes,count)
   await perform(a,'assetSeal',{ref})
   assert.equal((await view(b,ref)).object.sealed,true)
   await assert.rejects(perform(a,'assetMint',{ref,peer:b,units:'0.01'}))
   assert.equal(writes,count+1)
 })
 await t.test('A sponsored bundle charges only the reserve and closing it refunds the unspent part',async()=>{
   const beforeA=(await get(a)).account.balanceWEE
   const {id:ref}=await perform(a,'sponsor',{peer:b,units:'1',max:'0.00013',until:new Date(now+600000).toISOString()})
   const reserve=(await view(b,ref)).object
   assert.deepEqual([reserve.owner,reserve.to,reserve.remaining,reserve.max],[a,b,1_000_000,130])
   const payment={peer:[a,c],units:['1','2.5'],sponsor:ref}
   const beforeB=(await get(b)).account.balanceWEE,beforeC=(await get(c)).account.balanceWEE
   const bundle=await perform(b,'bundle',payment)
   assert.deepEqual([bundle.sponsor,bundle.paidWEE,bundle.amount],[a,130,3_500_000])
   assert.equal(beforeB-(await get(b)).account.balanceWEE,3_500_000)
   assert.equal((await get(c)).account.balanceWEE-beforeC,2_500_000)
   assert.equal((await get(a)).account.balanceWEE,beforeA-65)
   assert.equal((await view(a,ref)).object.remaining,999_870)
   const count=writes
   await assert.rejects(perform(b,'cancel',{ref}))
   assert.equal(writes,count)
   const cancelled=await perform(a,'cancel',{ref})
   assert.equal(cancelled.amount,999_870)
   assert.equal(cancelled.to,a)
   assert.equal((await get(a)).account.balanceWEE,beforeA+1_000_000-130-2*65)
   for(const user of [a,b]){
     const closed=(await view(user,ref)).object
     assert.ok(closed.closed)
     assert.equal(closed.remaining,0)
   }
   await assert.rejects(perform(b,'bundle',payment))
   await assert.rejects(perform(a,'cancel',{ref}))
   assert.equal(writes,count+1)
 })
 await t.test('A reserved swap is atomic, cannot be reused, and a cancelled offer returns its full deposit',async()=>{
   const {id:token}=await perform(a,'assetCreate',{symbol:'POM',decimals:'2',units:'10',cap:'10',transferable:'on'})
   const until=new Date(now+600_000).toISOString()
   const balances=async user=>{
     const state=await get(user)
     return [state.account.balanceWEE,state.assets.find(x=>x.ref===token)?.balance??0]
   }
   const [cashA]=await balances(a),[cashB]=await balances(b)
   const {id:ref}=await perform(a,'swap',{give:token,want:'KIWI',units:'1.25',price:'2.25',until,peer:b})
   assert.deepEqual(await balances(a),[cashA-65,875])
   assert.deepEqual(await balances(b),[cashB,0])
   const offer=(await get(b)).portfolio.items.find(x=>x.ref===ref).object
   assert.deepEqual([offer.owner,offer.to,offer.give,offer.amount,offer.want,offer.price],[a,b,token,125,'KIWI',2_250_000])
   assert.ok(!(await get(c)).portfolio.items.some(x=>x.ref===ref))
   const count=writes
   await assert.rejects(perform(c,'fill',{ref}))
   await assert.rejects(perform(b,'swapCancel',{ref}))
   assert.equal(writes,count)
   const filled=await perform(b,'fill',{ref})
   assert.deepEqual([filled.ref,filled.amount,filled.price],[ref,125,2_250_000])
   assert.deepEqual(await balances(a),[cashA+2_250_000-65,875])
   assert.deepEqual(await balances(b),[cashB-2_250_000-65,125])
   const closed=(await view(a,ref)).object
   assert.deepEqual([closed.closed,closed.taker],[true,b])
   await assert.rejects(perform(b,'fill',{ref}))
   await assert.rejects(perform(a,'swapCancel',{ref}))
   assert.equal(writes,count+1)
   const [available]=await balances(a)
   const reverse=await perform(a,'swap',{give:'KIWI',want:token,units:'2.25',price:'1.25',until})
   assert.deepEqual([reverse.amount,reverse.price,reverse.to],[2_250_000,125,null])
   assert.deepEqual(await balances(a),[available-2_250_000-65,875])
   await assert.rejects(perform(b,'swapCancel',{ref:reverse.id}))
   const cancelled=await perform(a,'swapCancel',{ref:reverse.id})
   assert.deepEqual([cancelled.ref,cancelled.amount,cancelled.give],[reverse.id,2_250_000,'KIWI'])
   assert.deepEqual(await balances(a),[available-2*65,875])
   assert.deepEqual(await balances(b),[cashB-2_250_000-65,125])
   assert.ok((await view(a,reverse.id)).object.closed)
   await assert.rejects(perform(b,'fill',{ref:reverse.id}))
   await assert.rejects(perform(a,'swapCancel',{ref:reverse.id}))
   assert.equal(writes,count+3)
 })
})
