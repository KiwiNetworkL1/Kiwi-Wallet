import {createHash} from 'node:crypto'
import {canonical} from '../dist/v24/vault.js'
const receiptId=tx=>createHash('sha256').update(canonical(tx)).digest('hex')
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {lookupSeed,submit,primarySeeds} from '../dist/v24/rpc.js'
import {transactionInfo} from '../dist/v24/details.js'
import {parseSeedRequest,prepareSeed,seedReturn,seedPayload} from '../dist/v24/seeds.js'

const state = '91'.repeat(16)
const account = {address:'kc'+'a'.repeat(64),nonce:3,balanceWEE:1_000_065,funded:true}
const recipient = 'kc'+'b'.repeat(64)
const first = '#seeds?op=connect&state='+state+'&site=live&lang=fr'
const name = 'anne-75'
const claim = first.replace('connect','seedClaim')+'&name='+name
const req = parseSeedRequest(claim)
const data = {head:'1'.repeat(64),network:'Devnet',chainId:'kiwi-devnet-1',height:99,
 priceWEE:1_000_000,feeWEE:65,name,seed:{name,owner:account.address,primary:false}}
const id = 'a'.repeat(64)

test('Only public fields are returned on the fixed Seeds origins',()=>{
 const connect=parseSeedRequest(first)
 const reply=seedReturn(connect,'connected',account.address)
 assert.equal(reply,'https://seeds.kiwinetwork.org/#wallet?state='+state+'&result=connected&account='+account.address)
 assert.equal(seedReturn(req,'cancel',account.address),'https://seeds.kiwinetwork.org/#wallet?state='+state+'&result=cancel')
 const tmp=parseSeedRequest(claim.replace('live','temp'))
 assert.equal(seedReturn(tmp,'success',account.address,id),'https://kiwi-seeds.funnydragonfly16.chatgpt.site/#wallet?state='+state+'&result=success&account='+account.address+'&tx='+id)
 assert.throws(()=>seedReturn(req,'success',account.address,'123'))
 for(const bad of [claim+'&callback=x',claim+'&state='+state,first+'&name=other',first+'&recipient='+recipient,
  first.replace('connect','call'),first.replace(state,'0'),first.replace('live','other'),first.replace('live','__proto__'),
  ...['ab','-ab','alice-','ab--bc','hello.kiwi','abc%3C','a'.repeat(33)].map(s=>claim.replace(name,s))]){
   assert.equal(parseSeedRequest(bad),null,bad)
 }
})
test('Wallet derives keys, price and nonce from trusted policy and local account',()=>{
 const body=prepareSeed(req,account,null)
 assert.deepEqual(body,{chainId:data.chainId,kind:'seedClaim',nonce:3,name,priceWEE:1000000})
 assert.throws(()=>prepareSeed(req,account,data.seed),/SEED_TAKEN/)
 assert.throws(()=>prepareSeed(req,{...account,balanceWEE:1_000_064},null),/FUNDS/)
 const primary=parseSeedRequest(claim.replace('seedClaim','seedPrimary'))
 assert.throws(()=>prepareSeed(primary,account,null),/SEED_OWNER/)
 assert.throws(()=>prepareSeed(primary,account,{...data.seed,primary:true}),/SEED_PRIMARY/)
 const tx=parseSeedRequest(claim.replace('seedClaim','seedTransfer')+'&recipient='+recipient)
 assert.equal(prepareSeed(tx,account,data.seed).recipient,recipient)
 for(const bad of [{priceWEE:9999},{nonce:1.2},{name:'name.kiwi'},{recipient},{kind:'call'},{chainId:'other'}]){
  assert.equal(seedPayload(account.address,{...body,...bad}),null)
 }
})
test('Registry and receipt validation, pinned payment and correct purchased amount',async t=>{
 const body=prepareSeed(req,account,null)
 const event={actor:account.address,name,kind:'seedClaim',operation:'seedClaim',priceWEE:data.priceWEE,paidWEE:65,bonusWEE:0,id,height:100}
 const res={event,hash:id,account:{...account,nonce:4,balanceWEE:0}}
 const envelope={publicKey:id,signature:'0'.repeat(128),body}
 event.id=receiptId(envelope)
 const responses=[data,{...data,reserved:true},{...data,name:'wrong'},res,{...res,event:{...event,name:'wrong'}}]
 const fn=t.mock.method(globalThis,'fetch',async()=>Response.json(responses.shift()))
 const result=await lookupSeed(name)
 assert.deepEqual(result,{...data.seed,head:data.head})
 await assert.rejects(lookupSeed(name),{code:'SEED_RESERVED'})
 await assert.rejects(lookupSeed(name),{code:'INVALID_RESPONSE'})
 assert.deepEqual(await submit(envelope,{expectedHead:result.head}),res)
 assert.equal(fn.mock.calls[3].arguments[0],'https://scan.kiwinetwork.org/api/devnet/tx?head='+data.head)
 await assert.rejects(submit(envelope),{code:'INVALID_RESPONSE',uncertain:true})
 await assert.rejects(submit({...envelope,body:{...body,amount:500}}),{code:'INVALID_ARGS'})
 assert.equal(fn.mock.callCount(),5)
 const details=transactionInfo({event},account.address)
 assert.equal(details.amount,1_000_000)
 assert.equal(details.fee,65)
 assert.equal(details.net,-1_000_065)
 assert.equal(details.subtitle,name+'.kiwi')
 const received=transactionInfo({event:{...event,kind:'seedTransfer',recipient}},recipient)
 assert.equal(received.net,0)
 assert.equal(received.title,'Seed reçue')
})

test('Reverse lookup filters system keys, batches, and pins the same registry version',async t=>{
 const list=Array.from({length:131},(_,i)=>'kc'+(i+1).toString(16).padStart(64,'0'))
 const fn=t.mock.method(globalThis,'fetch',async (path,options)=>{
  const u=new URL(path)
  assert.equal(u.origin+u.pathname,'https://scan.kiwinetwork.org/api/devnet/seeds')
  assert.equal(options.cache,'no-store')
  assert.equal(options.credentials,'omit')
  const rows=u.searchParams.get('addresses').split(',')
  assert.equal(u.searchParams.get('height'),rows[0]===list[0]?null:String(data.height))
  assert.ok(rows.every(a=>list.includes(a)))
  return Response.json({...data,primary:{[rows[0]]:'n-'+list.indexOf(rows[0]),[recipient]:'unrelated'}})
 })
 const found=await primarySeeds([...list,'kc:treasury',list[1],null,'secret','kc'+'0'.repeat(64)])
 assert.equal(fn.mock.callCount(),3)
 assert.deepEqual([...found.values()],['n-0.kiwi','n-64.kiwi','n-128.kiwi'])
})
test('Only canonical primary names for the right network are shown',async t=>{
 let response
 t.mock.method(globalThis,'fetch',async()=>Response.json(response))
 for(const invalid of [{primary:null},{network:'Testnet'},{primary:{[recipient]:'evil.kiwi'}},
  {primary:{[recipient]:'bad<script>'}},{primary:{[recipient]:'dupe',[account.address]:'dupe'}}]){
  response={...data,primary:{},...invalid}
  await assert.rejects(primarySeeds([recipient,account.address]))
 }
 response={...data,primary:{}}
 assert.equal((await primarySeeds([recipient])).size,0)
})
