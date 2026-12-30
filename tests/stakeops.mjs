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
import {snapshot,submit,previewAction,previewStake} from '../dist/v24/rpc.js'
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

test('Wallet staking, actual season rewards, Roots and governance',{
 skip:!root&&'Run npm run test:full with the verified Devnet kit'
},async t=>{
 const temp=mkdtempSync(join(tmpdir(),'kiwi-wallet-stakeops-'))
 t.after(()=>rmSync(temp,{recursive:true,force:true}))
 cpSync(join(root,'worker'),temp,{recursive:true})
 // Use the current action set from block one in this test copy only.
 const file=join(temp,'upgrade.mjs')
 writeFileSync(file,readFileSync(file,'utf8').replace(/('kiwi-devnet-1':)\d+/,"'kiwi-devnet-1':1"))
 // Keep 12-block seasons, production economics and reward rules. Move only
 // their activation heights to genesis inside the disposable fixture.
 for(const [name,marker,replacement] of [
   ['seasons.mjs','?1:104,length:12','?1:1,length:12'],
   ['staking.mjs',"'kiwi-devnet-1'?128:null","'kiwi-devnet-1'?1:null"],
   ['issuance.mjs','economicsHeight=128','economicsHeight=1']
 ]){
   const f=join(temp,name),source=readFileSync(f,'utf8')
   assert.ok(source.includes(marker),'Check activation fixture for '+name)
   writeFileSync(f,source.replace(marker,replacement))
 }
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
 async function submitQuote(state,q){
   const tx=await vault.sign(state.account.address,q.body)
   const {event,account,hash}=await submit(tx,{expectedHead:state.head,expectedHeight:state.height+1,
     expectedFee:q.fee,expectedBonus:q.bonus,expectedBalance:q.balance,expectedAction:q.order})
   const refreshed=await get(state.account.address)
   assert.equal(refreshed.head,hash)
   assert.equal(refreshed.blocks[0].event.id,event.id)
   assert.deepEqual(refreshed.account,account)
   return event
 }
 async function stake(user,kind,fields={}){
   const state=await get(user)
   const body={kind,chainId,nonce:state.account.nonce,...fields}
   return submitQuote(state,await previewStake(user,state,body))
 }
 async function perform(user,kind,fields){
   const state=await get(user),form=new FormData()
   for(const [key,value] of Object.entries(fields))for(const item of [].concat(value))form.append(key,item)
   const body=orderFromForm(state,kind,form)
   return submitQuote(state,checkReview(await previewAction(state,body)))
 }
 async function rejected(user,kind,fields){
   const count=writes,state=await get(user)
   await assert.rejects(perform(user,kind,fields))
   assert.equal(writes,count,'Invalid review submitted a '+kind+' transaction')
   assert.equal((await get(user)).head,state.head)
 }
 async function account(user){
   const state=await get(user)
   const r=await fetch('https://scan.kiwinetwork.org/api/devnet/accounts/'+user+'?height='+state.height)
   assert.equal(r.status,200)
   const row=await r.json()
   assert.equal(row.head,state.head)
   return row
 }
 for(const user of [a,b,c])await stake(user,'fund')
 for(const user of [a,b])await stake(user,'bond',{amount:2_000_000})
 const mandate={peer:b,percent:'15.25',duration:'2'}
 const revoke={revoke:'yes'}
 await t.test('Roots uses the active bond only and does not change it',async()=>{
   await rejected(c,'roots',{objective:'region'})
   await rejected(a,'roots',{objective:'bad'})
   const result=await perform(a,'roots',{objective:'region'})
   assert.equal(result.stake,2_000_000)
   assert.equal(result.objective,'region')
   assert.equal(result.votes.region,2_000_000)
   assert.equal(result.votes.uniform,2_000_000)
   assert.equal((await account(a)).objective,'region')
   assert.equal((await get(a)).stake.amount,2_000_000)
 })
 await t.test('A 15.25% delegation starts next season, routes only rewards, then can be revoked',async()=>{
   await rejected(a,'delegateRewards',revoke)
   for(const patch of [{peer:a},{peer:c},{duration:'0'},{duration:'53'},{percent:'0'},{percent:'100.01'},{percent:'1.234'}]){
     await rejected(a,'delegateRewards',{...mandate,...patch})
   }
   const before=await get(a)
   assert.equal(before.season.number,1)
   const grant=await perform(a,'delegateRewards',mandate)
   assert.deepEqual([grant.to,grant.bps,grant.from,grant.through,grant.revoked],[b,1525,2,3,false])
   const after=await account(a)
   assert.equal(before.account.balanceWEE-after.account.balanceWEE,65)
   assert.equal(after.stake.amount,2_000_000)
   assert.equal(after.reservedWEE,0)
   assert.deepEqual(after.staking.delegation,{to:b,bps:1525,from:2,through:3})
   await rejected(b,'delegateRewards',revoke)
   let end
   // Close the first season without a reward pool. No rounding residue then
   // affects the independently calculated fractions for the second season.
   for(let h=grant.height+1;h<=12;h++)end=await stake(a,'allow',{owner:c,amount:h})
   assert.equal(end.staking.closing,true)
   assert.equal(end.staking.delegated,undefined)
   assert.equal(end.staking.stakePoolWEE,0)
   assert.equal((await get(a)).season.number,2)
   // Generate the pool through actual transfer fees. Weights are equal.
   async function fill(target){
     let event
     for(let h=(await get(c)).height;h<target;h++){
       const q=(await get(c)).transfer
       event=await stake(c,'call',{operation:'transfer',version:q.version,
         recipient:b,args:[100],...transferTerms('',q.feeWEE)})
     }
     return event.staking
   }
   const harvest=await fill(24)
   assert.equal(harvest.closing,true)
   assert.ok(harvest.stakePoolWEE>0)
   const scale=10n**27n
   const half=BigInt(harvest.stakePoolWEE)*scale/2n
   const delegated=half*1525n/10000n
   assert.deepEqual(harvest.delegated,[{from:a,to:b,atoms:String(delegated)}])
   for(const [user,atoms] of [[a,half-delegated],[b,half+delegated]]){
     const current=await get(user)
     assert.equal(current.stake.amount,2_000_000)
     assert.equal(current.staking.paidWEE,Number(atoms/scale))
     assert.equal(current.staking.fractionAtoms,String(atoms%scale))
   }
   const cancelled=await perform(a,'delegateRewards',revoke)
   assert.deepEqual([cancelled.to,cancelled.bps,cancelled.through,cancelled.revoked],[null,0,0,true])
   assert.equal((await account(a)).staking.delegation,null)
   await rejected(a,'delegateRewards',revoke)
   assert.equal((await fill(36)).delegated,undefined)
   assert.equal((await get(a)).stake.amount,2_000_000)
 })
 await t.test('A poll preserves voting weights at creation and rejects duplicates and late voting',async()=>{
   const question='Faut-il privilégier les paiements ?'
   const until=new Date(now+600_000).toISOString()
   await rejected(c,'pollCreate',{question,until})
   await rejected(a,'pollCreate',{question,until:new Date(now+30_000).toISOString()})
   const before=await get(a)
   const poll=await perform(a,'pollCreate',{question,until}),ref=poll.id
   assert.equal(poll.ref,ref)
   assert.equal(poll.snapshot,before.height)
   assert.equal(poll.eligibleWEE,4_000_000)
   assert.equal(poll.quorumWEE,1_333_334)
   assert.equal((await view(a,ref)).object.question,question)
   await rejected(a,'pollCreate',{question,until})
   await rejected(a,'pollClose',{ref})
   await stake(c,'bond',{amount:2_000_000})
   await stake(b,'unbond',{amount:1_000_000})
   await rejected(c,'pollVote',{ref,choice:'yes'})
   const ballot=await perform(b,'pollVote',{ref,choice:'yes'})
   assert.equal(ballot.weightWEE,2_000_000)
   assert.equal(ballot.yesWEE,2_000_000)
   assert.equal((await view(b,ref)).object.voters,1)
   await rejected(b,'pollVote',{ref,choice:'no'})
   now+=600_000
   await rejected(a,'pollVote',{ref,choice:'yes'})
   const close=await perform(a,'pollClose',{ref})
   assert.equal(close.result,'approved')
   assert.equal(close.voters,1)
   assert.equal(close.turnoutWEE,2_000_000)
   assert.equal((await view(b,ref)).object.closed,true)
   await rejected(a,'pollClose',{ref})
   assert.equal((await get(b)).stake.amount,1_000_000)
 })
 await t.test('Sap protects a payment until the third vote, then both note outputs are spendable once',async()=>{
   const guardians=[]
   for(let i=0;i<4;i++){
     const g=await vault.add('Guardian '+i)
     guardians.push(g)
     await stake(g,'fund')
     await stake(g,'bond',{amount:2_000_000})
     await stake(g,'allow',{owner:a,amount:1_000_000})
   }
   await rejected(a,'note',{peer:[...guardians.slice(0,3),guardians[0]],units:'2'})
   const note=await perform(a,'note',{peer:guardians,units:'2'})
   assert.equal((await view(a,note.id)).object.amount,2_000_000)
   await rejected(a,'pip',{ref:note.id,peer:guardians[0],units:'1'})
   const pip=await perform(a,'pip',{ref:note.id,peer:b,units:'1.2'})
   const ref=pip.id
   assert.equal(pip.status,'pending')
   assert.equal((await view(a,note.id)).object.pending,ref)
   assert.equal((await view(b,ref)).object.recipient,b)
   for(const g of guardians){
     assert.equal((await get(g)).reservedWEE,600_000)
     assert.equal((await view(g,ref)).object.status,'pending')
   }
   await rejected(a,'noteCash',{ref:note.id})
   await rejected(a,'pipIndex',{ref})
   await rejected(a,'pipCancel',{ref})
   await rejected(a,'cover',{ref,peer:b,units:'0.5'})
   const cover=await perform(c,'cover',{ref,peer:b,units:'0.5'})
   assert.equal((await view(b,cover.id)).object.pip,ref)
   await rejected(c,'settleCover',{ref:cover.id})
   const first=await stake(guardians[0],'pipVote',{ref})
   assert.equal(first.approved,1)
   const count=writes
   await assert.rejects(stake(guardians[0],'pipVote',{ref}))
   assert.equal(writes,count)
   const second=await stake(guardians[1],'pipVote',{ref})
   assert.equal(second.status,'pending')
   assert.equal(second.approved,2)
   assert.equal((await get(guardians[0])).reservedWEE,600_000)
   const third=await stake(guardians[2],'pipVote',{ref})
   assert.equal(third.status,'open')
   assert.equal(third.approved,3)
   assert.equal(third.staking.newCredits.filter(x=>x.order===ref).reduce((s,x)=>s+x.refundWEE,0),195)
   assert.equal(third.staking.newCredits.filter(x=>x.order===ref).reduce((s,x)=>s+x.rewardWEE,0),16)
   for(const g of guardians)assert.equal((await get(g)).reservedWEE,0)
   assert.equal((await view(a,note.id)).object.spent,ref)
   assert.equal((await view(b,ref+':0')).object.amount,1_200_000)
   assert.equal((await view(a,ref+':1')).object.amount,800_000)
   const indexed=await perform(b,'pipIndex',{ref})
   assert.equal(indexed.status,'indexed')
   assert.deepEqual(indexed.outputs,[ref+':0',ref+':1'])
   const settled=await perform(c,'settleCover',{ref:cover.id})
   assert.equal(settled.to,c)
   assert.equal(settled.amount,500_000)
   assert.equal(settled.expired,false)
   await rejected(c,'settleCover',{ref:cover.id})
   await rejected(a,'noteCash',{ref:ref+':0'})
   for(const [owner,key,amount] of [[b,ref+':0',1_200_000],[a,ref+':1',800_000]]){
     const cash=await perform(owner,'noteCash',{ref:key})
     assert.equal(cash.amount,amount)
     assert.equal(cash.recipient,owner)
     assert.equal((await view(owner,key)).object.spent,cash.id)
     await rejected(owner,'noteCash',{ref:key})
   }
 })
})
