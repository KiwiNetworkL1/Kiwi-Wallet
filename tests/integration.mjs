import {checkReview} from './check-review.js'
// Optional compatibility test with the actual Kiwi worker. Creates only
// process-local SQLite databases. fetch is replaced and can never leave here.
import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,cpSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tmpdir} from 'node:os'
import {snapshot,submit,readTestStake,previewStake,previewAction,readObject} from '../dist/v24/rpc.js'
import {transferTerms} from '../dist/v24/actions.js'
import {orderFromForm} from '../dist/v24/forms.js'

const root=process.env.KIWI_TEST_COPY
const dev='kiwi-devnet-1',rail='kiwi-testnet-1'
test('Wallet v24 against the ledger in memory, both networks, no external requests',{
 skip:!root&&'Run npm run test:full with the verified Devnet kit'
},async t=>{
 const temp=mkdtempSync(join(tmpdir(),'kiwi-wallet-interop-'))
 t.after(()=>rmSync(temp,{recursive:true,force:true}))
 // Activate the exact production action set on block one only in this copy.
 cpSync(join(root,'worker'),temp,{recursive:true})
 const file=join(temp,'upgrade.mjs')
 writeFileSync(file,readFileSync(file,'utf8').replace(/('kiwi-(?:devnet|testnet)-1':)\d+/g,(_,key)=>key+'1'))
 const {devnetRequest}=await import(pathToFileURL(join(temp,'devnet.mjs')))
 const {open}=await import(pathToFileURL(join(root,'devnet/sqlite.mjs')))
 const {identity}=await import(pathToFileURL(join(root,'tests/fixtures/issuance.mjs')))
 const db={[dev]:open(':memory:'),[rail]:open(':memory:')}
 t.after(()=>Object.values(db).forEach(o=>o.close()))
 const now=Date.now()
 t.mock.method(Date,'now',()=>now)
 t.mock.method(globalThis,'fetch',(url,opt)=>{
   const network=new URL(url).pathname.startsWith('/api/testnet/')?rail:dev
   return devnetRequest(new Request(url,opt),db[network],network,undefined,{chainId:'local-fixture'})
 })
 const a=identity(),b=identity(),c=identity()
 const get=x=>snapshot(x.address,{withBalances:true,withAssets:true})
 for(const person of [a,b,c])await submit(person.tx('fund',0))
 const pay=async(to,n)=>{
   const s=await get(a),quote=s.transfer
   return submit(a.tx('call',s.account.nonce,{recipient:to.address,args:[n],version:quote.version,operation:'transfer',
    ...transferTerms('Ref 122',quote.feeWEE)}),{expectedHead:s.head,expectedHeight:s.height+1,expectedFee:quote.feeWEE,expectedBonus:quote.rewardWEE})
 }
 const perform=async(person,kind,fields)=>{
   const s=await get(person),form=new FormData()
   for(const [k,v] of Object.entries(fields))for(const item of [].concat(v))form.append(k,item)
   const version=kind==='moduleRun'?(await readObject(s,fields.ref,'module')).version:undefined
   const body=orderFromForm(s,kind,form,version)
   const q=checkReview(await previewAction(s,body))
   const {event}=await submit(person.tx(kind,body.nonce,body),{expectedHead:s.head,expectedHeight:s.height+1,
    expectedFee:q.fee,expectedBonus:q.bonus,expectedBalance:q.balance,expectedAction:q.order})
   return event
 }
 const payment=await pay(b,5000000)
 assert.equal(payment.event.memo,'Ref 122')
 assert.equal((await get(a)).v2,true)
 assert.equal((await perform(b,'refund',{ref:payment.event.id,units:'1'})).amount,1000000)
 await assert.rejects(perform(b,'refund',{ref:payment.event.id,units:'5'}),/REFUND/)
 const group=await perform(a,'bundle',{peer:[b.address,c.address],units:['1','2.5']})
 assert.equal(group.amount,3500000)
 assert.equal(group.paidWEE,130)
 const asset=await perform(a,'assetCreate',{symbol:'EXM',decimals:2,units:'20.5',cap:'30',transferable:'on'})
 assert.equal((await get(a)).assets[0].balance,2050)
 await perform(a,'assetSend',{ref:asset.id,peer:b.address,units:'1.05'})
 const recipient=await get(b)
 assert.equal(recipient.assets[0].balance,105)
 assert.equal(recipient.blocks[0].event.kind,'assetSend')
 assert.equal(recipient.blocks[0].event.ref,asset.id)
 const plan=await perform(a,'schedule',{peer:b.address,start:new Date(now+120000).toISOString(),count:3,minutes:5,units:2})
 t.mock.method(Date,'now',()=>now+130000)
 assert.equal((await perform(b,'collect',{ref:plan.id})).amount,2000000)
 t.mock.method(Date,'now',()=>now+450000)
 const cancel=await perform(a,'cancel',{ref:plan.id})
 assert.equal(cancel.amount,2000000)
 assert.equal(cancel.vestedWEE,2000000)
 assert.equal((await readObject(await get(a),plan.id,'schedule')).closed,true)
 const program=await perform(a,'moduleCreate',{peer:b.address,second:c.address})
 const split=await perform(a,'moduleRun',{ref:program.id,units:'0.000101'})
 assert.deepEqual(split.payments,[{to:b.address,amount:50},{to:c.address,amount:51}])
 const treasury=await perform(a,'vaultCreate',{peer:b.address,units:12,limit:6})
 const proposal=await perform(a,'vaultPropose',{ref:treasury.id,peer:c.address,units:2})
 await assert.rejects(perform(a,'vaultVote',{ref:proposal.id}),/VAULT_AUTH/)
 await assert.rejects(perform(a,'vaultExecute',{ref:proposal.id}),/VAULT_AUTH/)
 await perform(b,'vaultVote',{ref:proposal.id})
 const executed=await perform(a,'vaultExecute',{ref:proposal.id})
 assert.equal(executed.to,c.address)
 assert.equal((await readObject(await get(a),treasury.id,'vault')).balanceWEE,10_000_000)
 const testAction=async(kind,fields={})=>{
   const s=await readTestStake(c.address)
   const tx=c.tx(kind,s.account.nonce,fields,rail)
   const q=await previewStake(c.address,s,tx.body)
   if(kind==='call')Object.assign(tx,c.tx(kind,s.account.nonce,{...fields,...transferTerms('Test',q.fee)},rail))
   return submit(tx,{network:rail,expectedHead:s.head,expectedHeight:s.height+1,expectedFee:q.fee,expectedBonus:q.bonus,expectedBalance:q.balance})
 }
 await testAction('fund')
 await testAction('call',{operation:'transfer',version:1,recipient:b.address,args:[100]})
 await testAction('bond',{amount:(await readTestStake(c.address)).account.balanceWEE-65})
 assert.equal((await readTestStake(c.address)).account.balanceWEE,0)
 assert.equal((await testAction('unbond',{amount:50000})).account.balanceWEE,49935)
})
