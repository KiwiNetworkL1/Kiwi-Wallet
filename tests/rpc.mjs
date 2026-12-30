import {createHash} from 'node:crypto'
import {canonical} from '../dist/v24/vault.js'
const receiptId=tx=>createHash('sha256').update(canonical(tx)).digest('hex')
import test from 'node:test'
import assert from 'node:assert/strict'
import {movement,parseAmount,snapshot,submit} from '../dist/v24/rpc.js'

const chainId='kiwi-devnet-1',publicKey='a'.repeat(64),sender='kc'+publicKey
const recipient='kc'+'b'.repeat(64),author='kc'+'c'.repeat(64)
const signature='d'.repeat(128),id='1'.repeat(64),head='2'.repeat(64),height=29
const base={network:'Devnet',chainId,head,height}
const envelope={
  publicKey,signature,body:{kind:'call',operation:'transfer',version:2,recipient,args:[1200],chainId,nonce:6}
}
const event={kind:'call',operation:'transfer',version:2,actor:sender,recipient,author,amount:1200,
  id:receiptId(envelope),height,paidWEE:91,bonusWEE:2}
const account={address:sender,balanceWEE:2871,nonce:7,funded:true}
const block={tx:envelope,chainId,height,event,hash:head,timestamp:1808000000000}
const data={...base,account,blocks:[block],reservedWEE:1000,stake:{type:'stake',owner:sender,amount:1500}}
const active={id:'transfer',cost:6,referenceCost:8,calls:9,author,version:2,pending:null}
const live={...base,functions:[active]}
const result={event,account,hash:head}

function mock(t,...answers) {
  const calls=[]
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    calls.push({url,options})
    const answer=answers.shift()
    if (answer instanceof Error) throw answer
    if (answer instanceof Response) return answer
    assert.ok(answer,'unexpected fetch')
    return Response.json(answer)
  })
  return calls
}

test('Decimal amounts are exact, positive and bounded in whole WEE',()=>{
  for(const [text,wee] of [['1',1000000],['0,000001',1],['.1',100000],[',5',500000],[' 003.14000 ',3140000],
    ['1000000,000000',1e12],['999999.999999',999999999999]])assert.equal(parseAmount(text),wee)
  for(const s of ['0','.,2','1.','-1','+1','1,2.3','1,0000012','1 000','0x1','1000000.000001','1e+1',
    '0.000000','',' ',null,1,1n,NaN,'2'.repeat(15000)])assert.throws(()=>parseAmount(s),{code:'AMOUNT'})
})

test('Snapshot pins transfer quote to account height and checks HTTP isolation',async t=>{
  const calls=mock(t,data,live)
  const snap=await snapshot(sender)
  assert.deepEqual(snap,{height,head,account,blocks:[block],reservedWEE:1000,stake:data.stake,
    transfer:{version:2,feeWEE:91,rewardWEE:2,author}})
  assert.equal(calls[0].url,'https://scan.kiwinetwork.org/api/devnet/accounts/'+sender+'?limit=25')
  assert.equal(calls[1].url,'https://scan.kiwinetwork.org/api/compute/live?height=29&limit=1')
  for(const {options} of calls){
    assert.equal(options.method,'GET')
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
    assert.equal(options.cache,'no-store')
    assert.equal(options.referrerPolicy,'no-referrer')
    assert.equal(options.body,undefined)
  }
})

test('Pagination remains exclusive and pending programs reset reward counter',async t=>{
  const page={...data,blocks:[],stake:null,reservedWEE:0}
  const previous={...active,calls:10000}
  const pending={version:3,activation:30,cost:5,author:recipient}
  const calls=mock(t,page,{...live,functions:[previous]},page,{...live,functions:[{...previous,pending}]})
  assert.deepEqual((await snapshot(sender,{before:23})).transfer,{version:2,feeWEE:89,rewardWEE:0,author})
  assert.equal(calls[0].url.endsWith('?limit=25&before=23'),true)
  assert.deepEqual((await snapshot(sender)).transfer,{version:3,feeWEE:88,rewardWEE:3,author:recipient})
})

test('Reject mixed networks, changed heads, wrong owners and malformed pages',async t=>{
  const calls=mock(t,{...data,chainId:'kiwi-devnet-local-1'},data,{...live,head:id},{...data,account:{...account,address:author}},
    {...data,blocks:[block,block]},data,{...live,functions:[{...active,cost:-1}]})
  await assert.rejects(snapshot('../status'),{code:'ADDRESS'})
  await assert.rejects(snapshot(sender,{before:-1}),{code:'INVALID_ARGS'})
  assert.equal(calls.length,0)
  await assert.rejects(snapshot(sender),{code:'CHAIN'})
  await assert.rejects(snapshot(sender),{code:'HEAD_CHANGED'})
  for(let i=0;i<3;i++)await assert.rejects(snapshot(sender),{code:'INVALID_RESPONSE'})
})

test('Submit forwards a signed transfer or funding request verbatim',async t=>{
  const fund={publicKey,signature,body:{chainId,kind:'fund',nonce:0}}
  const funding={account:{...account,nonce:1,balanceWEE:100000000},hash:head,
    event:{height,actor:sender,id:receiptId(fund),kind:'fund',operation:'fund',amount:100000000,paidWEE:0,bonusWEE:0}}
  const calls=mock(t,new Response(JSON.stringify(result),{status:201}),funding)
  assert.deepEqual(await submit(envelope),result)
  assert.deepEqual(await submit(fund),funding)
  assert.equal(calls.length,2)
  for(const [i,{url,options}] of calls.entries()){
    assert.equal(url,'https://scan.kiwinetwork.org/api/devnet/tx')
    assert.equal(options.method,'POST')
    assert.equal(options.headers['Content-Type'],'application/json')
    assert.equal(options.body,JSON.stringify([envelope,fund][i]))
    assert.equal(options.redirect,'error')
    assert.equal(options.credentials,'omit')
  }
})

test('Malformed envelope, implicit recipient and stale nonce never cause a retry',async t=>{
  const calls=mock(t,Response.json({error:'STALE_NONCE'},{status:409}),new TypeError('network'),{...result,event:{...event,amount:2}})
  await assert.rejects(submit({...envelope,privateKey:'do not send'}),{code:'INVALID_ARGS'})
  await assert.rejects(submit({...envelope,body:{...envelope.body,recipient:undefined}}),{code:'RECIPIENT'})
  await assert.rejects(submit({...envelope,body:{...envelope.body,chainId:'other'}}),{code:'CHAIN'})
  await assert.rejects(submit(envelope,{signal:AbortSignal.abort()}),{name:'AbortError'})
  assert.equal(calls.length,0)
  await assert.rejects(submit(envelope),{code:'STALE_NONCE',uncertain:false,status:409})
  await assert.rejects(submit(envelope),{code:'NETWORK',uncertain:true})
  await assert.rejects(submit(envelope),{code:'INVALID_RESPONSE',uncertain:true})
  assert.equal(calls.length,3)
})

test('Manual cancellation during POST is ambiguous and never resubmits',async t=>{
  const controller=new AbortController()
  const fn=t.mock.method(globalThis,'fetch',async(url,options)=>{
    controller.abort()
    options.signal.throwIfAborted()
  })
  await assert.rejects(submit(envelope,{signal:controller.signal}),{name:'AbortError',uncertain:true})
  assert.equal(fn.mock.callCount(),1)
})

test('Free balance includes fees and pending author aliases, never the stated locked principal',()=>{
  assert.equal(movement(block,sender),-1291)
  assert.equal(movement(block,recipient),1200)
  assert.equal(movement(block,author),2)
  assert.equal(movement({event:{...event,author:sender}},sender),-1289)
  assert.equal(movement({event:{...event,author:recipient}},recipient),1202)
  const delta=(fields,owner=sender)=>movement({event:{actor:sender,paidWEE:65,bonusWEE:0,amount:130,...fields}},owner)
  for(const kind of ['note','bond','shield','rebound'])assert.equal(delta({kind}),-195)
  for(const kind of ['noteCash','unbond','shieldClose'])assert.equal(delta({kind}),65)
  for(const kind of ['proposal','sap','invoice','roots','allow','pip','pipVote','pipIndex','pipCancel','shieldPay']){
    assert.equal(delta({kind}),-65)
  }
  assert.equal(delta({kind:'fund',paidWEE:0,amount:100000000}),100000000)
  for(const kind of ['invoicePay','joinOpen']){
    assert.equal(delta({kind,to:recipient}),-195)
    assert.equal(delta({kind,to:recipient},recipient),130)
  }
  assert.equal(delta({kind:'shieldApprove',settled:false,to:recipient},recipient),0)
  assert.equal(delta({kind:'shieldApprove',settled:true,to:recipient},recipient),130)
  assert.equal(delta({kind:'shieldApprove',settled:true,to:recipient}),-65)
  assert.equal(delta({kind:'join',participants:[recipient,author,sender],refunds:[90,40]},author),40)
  assert.equal(delta({kind:'tide',payees:[recipient,author,'kc:treasury'],paid:[90,20,20]},recipient),90)
  assert.equal(delta({kind:'call',operation:'cascade',recipients:[sender,recipient,recipient],values:[10,90,30]}),-185)
  assert.equal(delta({kind:'call',operation:'cascade',recipients:[sender,recipient,recipient],values:[10,90,30]},recipient),120)
  assert.equal(delta({kind:'unknown'}),null)
  assert.equal(delta({kind:'call',operation:'transfer'}),null)
  assert.equal(delta({kind:'tide',payees:[recipient],paid:[1]}),null)
  assert.equal(movement(null,sender),null)
})

test('The optional account history shows booked balances pinned to each block',async t=>{
  const totals={transactions:2,receivedWEE:7000,sentWEE:4129,feesWEE:91}
  const balances=[{height,balanceWEE:account.balanceWEE}]
  const page={...data,totals,balances}
  const calls=mock(t,page,live,{...page,totals:{...totals,receivedWEE:0},balances:[{height:3,balanceWEE:1}]},live,
    {...page,balances:[{height,balanceWEE:88}]},live)
  const snap=await snapshot(sender,{withBalances:true})
  assert.deepEqual(snap.balances,balances)
  assert.deepEqual(snap.totals,totals)
  assert.deepEqual(snap.blocks,[block])
  assert.ok(calls[0].url.endsWith('?limit=25&balances=1'))
  const inconsistent=await snapshot(sender,{withBalances:true})
  assert.equal(inconsistent.totals,undefined)
  assert.equal(inconsistent.balances,undefined)
  assert.equal((await snapshot(sender,{withBalances:true})).balances,undefined)
})

test('Season display uses the same block as the account and does not change the transfer quote',async t=>{
  const season={number:11,tone:'purple',label:'Purple 3'}
  const calls=mock(t,{...data,season},live)
  const snap=await snapshot(sender)
  assert.deepEqual(snap.season,season)
  assert.equal(calls.length,2)
  assert.equal(snap.transfer.feeWEE,91)
  assert.equal(snap.transfer.version,2)
})

test('First-run season lookup has no account identifier and rejects other chains',async t=>{
  const {welcomeSeason}=await import('../dist/v24/rpc.js')
  const current={number:5,tone:'jade',label:'Jade 2'}
  const calls=mock(t,{...base,current},{...base,current,network:'Testnet'},{...base,current,chainId:'other'})
  assert.deepEqual(await welcomeSeason(),current)
  assert.equal(calls[0].url,'https://scan.kiwinetwork.org/api/devnet/seasons')
  assert.equal(calls[0].options.credentials,'omit')
  assert.equal(calls[0].options.referrerPolicy,'no-referrer')
  for(let i=0;i<2;i++)await assert.rejects(welcomeSeason(),{code:'CHAIN'})
})

test('A later rewrite earns only the last step, both pending and active. Reject mixed quotes',async t=>{
  const next={version:3,activation:30,cost:5,author:recipient,rewardBaseCost:6}
  const v3={...active,...next,calls:9999,nextBonusWEE:1}
  const page=f=>({...live,functions:[f],economy:{active:true,grantWEE:100_000_000,grantsLeft:0}})
  mock(t,data,page({...active,pending:next,nextBonusWEE:1}),data,page(v3),data,page({...v3,calls:10000,nextBonusWEE:0}),
    data,page({...v3,nextBonusWEE:3}),data,page({...active,pending:{...next,rewardBaseCost:8}}))
  for(let n=0;n<2;n++){
    const snap=await snapshot(sender)
    assert.equal(snap.grantAvailable,false)
    assert.deepEqual(snap.transfer,{version:3,feeWEE:86,rewardWEE:1,author:recipient})
  }
  assert.equal((await snapshot(sender)).transfer.feeWEE,85)
  for(let n=0;n<2;n++)await assert.rejects(snapshot(sender),{code:'INVALID_RESPONSE'})
})
test('Signed identity, paid fee and next block must all match the confirmed transfer',async t=>{
 const options={expectedHead:head,expectedFee:91,expectedBonus:2,expectedHeight:height}
 const calls=mock(t,result,...[{id:head},{paidWEE:92},{bonusWEE:0},{height:height+1}].map(fields=>({...result,event:{...event,...fields}})))
 assert.deepEqual(await submit(envelope,options),result)
 for(let n=0;n<4;n++)await assert.rejects(submit(envelope,options),{code:'INVALID_RESPONSE',uncertain:true})
 assert.ok(calls.every(r=>r.url.endsWith('?head='+head)))
})

test('Mint history must match the request, while the wallet cannot submit an issuance',async t=>{
  const day=Math.floor(block.timestamp/86400000)
  const tx={publicKey,signature,body:{kind:'mint',chainId,amount:182_500,recipient,nonce:5,day}}
  const b={...block,tx,event:{...tx.body,id:receiptId(tx),height,actor:sender,operation:'mint',paidWEE:0,bonusWEE:0}}
  const page={...data,account:{...account,address:recipient,funded:false},blocks:[b],stake:null,reservedWEE:0}
  const answers=[page,live,...[{amount:182_501},{recipient:author}].map(diff=>({...page,blocks:[{...b,event:{...b.event,...diff}}]}))]
  const calls=mock(t,...answers)
  const snap=await snapshot(recipient)
  assert.equal(movement(snap.blocks[0],recipient),182_500)
  assert.equal(snap.account.funded,false)
  for(let i=0;i<2;i++)await assert.rejects(snapshot(recipient),{code:'INVALID_RESPONSE'})
  await assert.rejects(submit(tx),{code:'INVALID_ARGS'})
  assert.equal(calls.length,4)
  assert.ok(calls.every(c=>c.options.method==='GET'))
})

test('Staking rewards are optional on older heads and payouts never get counted a second time',async t=>{
  const staking={paidWEE:100,serviceWEE:5,stakeWEE:30,refundWEE:65,pendingWEE:0,deferredWEE:0}
  mock(t,{...data,staking},live,{...data,staking:{...staking,paidWEE:-1}},live)
  const s=await snapshot(sender)
  assert.deepEqual(s.staking,staking)
  await assert.rejects(snapshot(sender),{code:'INVALID_RESPONSE'})
  const pay={event:{...event,staking:{newCredits:[{address:recipient,stakeWEE:20}],payments:[]}}}
  assert.equal(movement(pay,recipient),1200)
  pay.event.staking.payments.push({address:recipient,amountWEE:20},{address:author,amountWEE:50})
  assert.equal(movement(pay,recipient),1220)
  assert.equal(movement(pay,author),52)
  pay.event.staking.payments[0].amountWEE=-20
  assert.equal(movement(pay,recipient),null)
})
test('Testnet account, quote, submission and rejection of a mixed network',async t=>{
  const {readTestStake,previewStake}=await import('../dist/v24/rpc.js')
  const testBase={...base,network:'Testnet',chainId:'kiwi-testnet-1'}
  const body={chainId:testBase.chainId,kind:'bond',amount:1000,nonce:7}
  const tx={...envelope,body},expectedId=receiptId(tx)
  const page={...data,...testBase,blocks:[]}
  const status={...testBase,compute:[{id:'transfer',version:2,pendingVersion:null}]}
  const review={...testBase,...body,address:sender,paidWEE:65,bonusWEE:0,locked:2500,balanceWEE:1806}
  const confirmed={hash:id,account:{...account,balanceWEE:1806,nonce:8},event:{
    kind:'bond',operation:'bond',id:expectedId,actor:sender,height:30,amount:1000,locked:2500,paidWEE:65,bonusWEE:0}}
  const calls=mock(t,page,status,review,confirmed,data,{...review,height:28},{...review,paidWEE:50},{...review,network:'Devnet'})
  const s=await readTestStake(sender)
  assert.equal(s.version,2)
  const r=await previewStake(sender,s,body)
  assert.equal(r.fee,65)
  await assert.rejects(submit(tx),{code:'CHAIN'})
  assert.deepEqual(await submit(tx,{network:testBase.chainId,expectedHead:r.head,expectedHeight:r.height+1,expectedFee:r.fee,expectedBonus:r.bonus}),confirmed)
  assert.deepEqual(calls.map(({url})=>url.split('/api/')[1]),['testnet/accounts/'+sender+'?limit=25','testnet/status?height=29','testnet/preview','testnet/tx?head='+head])
  await assert.rejects(readTestStake(sender),{code:'CHAIN'})
  await assert.rejects(previewStake(sender,s,body),{code:'HEAD_CHANGED'})
  await assert.rejects(previewStake(sender,s,body),{code:'INVALID_RESPONSE'})
  await assert.rejects(previewStake(sender,s,body),{code:'CHAIN'})
})

test('validator collateral and Sap share the same floor, impossible withdrawals are rejected',async t=>{
  const staking={paidWEE:0,serviceWEE:0,stakeWEE:0,refundWEE:0,pendingWEE:0,deferredWEE:0,
    validatorMinWEE:1200,withdrawableWEE:300}
  mock(t,{...data,staking},live,{...data,staking:{...staking,withdrawableWEE:500}},live)
  assert.deepEqual((await snapshot(sender)).staking,staking)
  await assert.rejects(snapshot(sender),{code:'INVALID_RESPONSE'})
})
