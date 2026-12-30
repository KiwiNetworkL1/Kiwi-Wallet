import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequest,parseRequest,readRequest} from '../dist/v24/requests.js'
import {requestQR} from '../dist/v24/qr.js'
import {paymentOrder,splitProgram,verifySplit,splitEffects,pairPolicy,unitInput,unitText,matchesReceipt,transferTerms} from '../dist/v24/actions.js'
import {transactionInfo} from '../dist/v24/details.js'
import {orderFromForm} from '../dist/v24/forms.js'
const address=n=>'kc'+n.repeat(64)
const [sender,a,b]=['a','b','c'].map(address)
const ref='3'.repeat(64)
const base={chainId:'kiwi-devnet-1',nonce:5,validUntil:Date.now()+100000,maxFeeWEE:65}
const request={chainId:'kiwi-testnet-1',recipient:b,amount:1000000000000,expires:1800000000000,memo:'sale.A-2027'}
test('Payment links bind the network, recipient, amount, expiry and public memo',()=>{
 const url=createRequest(request)
 assert.deepEqual(readRequest(url,request.expires-1),request)
 assert.deepEqual(parseRequest(url.slice(url.indexOf('#'))),request)
 for(const bad of [
  {}, null, [url],url+'\n',url+'&ref=B',url+'&amount=2',url.replace('#pay','?pay'),
  url.replace('testnet','prod'),url.replace(b,address('0')),url.replace('wee=1','wee=-1'),
  url.replace('wee=1','wee=9'),url.replace('wee=1','wee=01'),url.replace('sale','%20'),
  url.replace('https','http'),url.replace('wallet.','wallet.demo.'),url.replace('/#','/other#'),
  url.replace(request.memo,'abc\u202E'),url.replace(request.memo,'x'.repeat(25))
 ])assert.equal(parseRequest(bad),null)
 assert.throws(()=>readRequest(url,request.expires),/REQUEST_EXPIRED/)
 assert.throws(()=>createRequest({...request,memo:'A&B'}),/REQUEST/)
})
test('Version 10-M payment symbols match independent qrcode-terminal byte-mode vectors',()=>{
 for(const [memo,hash] of [
  ['','1bc838539b3f6ff55d26f88a13ead8768e6cd17c5c7184eeae90ae0dcd0852c9'],
  ['sale.A-2027','4c527b33c153182fcff95334dc96ccc62eea08e58bc02281b919fc3c3b88c3c3'],
  ['x'.repeat(24),'cb6af800b0f3ca26e09378a2114f1de8eff81917b591773a66efdc79eeff7d4a']
 ]){
  const url=createRequest({...request,memo})
  const image=requestQR(url), rows=Array.from({length:57},()=>Array(57).fill(0))
  assert.ok(!image.includes(url))
  assert.match(image,/viewBox="0 0 65 65"/)
  for(const [,left,top,width] of image.matchAll(/M(\d+) (\d+)h(\d+)v1H\d+z/g))rows[Number(top)-4].fill(1,Number(left)-4,Number(left)-4+Number(width))
  assert.equal(createHash('sha256').update(rows.flat().join('')).digest('hex'),hash)
 }
})
test('Public memos and display precision',()=>{
 assert.equal(transferTerms('é'.repeat(64),77).maxFeeWEE,77)
 for(const memo of ['é'.repeat(65),'\u202e','\n','a\u0000'])assert.throws(()=>transferTerms(memo,65),/MEMO/)
 for(const [n,d,s] of [[1,0,'1'],[50,2,'0,5'],[1025,2,'10,25'],[1,6,'0,000001'],[1e12,6,'1000000']]){
  assert.equal(unitInput(s,d),n)
  assert.equal(unitText(n,d),s)
 }
 for(const s of ['1.00000001','1e4','-2','0','','.','Infinity','2,2.1'])assert.throws(()=>unitInput(s,6))
})
test('Bundles enforce exact nested fields, positive amounts, unique addresses and fee caps',()=>{
 const actions=[{kind:'pay',to:a,amount:1},{kind:'pay',to:b,amount:1250000}]
 const tx={...base,kind:'bundle',actions,maxFeeWEE:130}
 assert.equal(paymentOrder(sender,tx).unitsWEE,1250001)
 for(const patch of [{actions:[]},{maxFeeWEE:131},{actions:[actions[0],actions[0]]},
  {actions:[{...actions[0],amount:0},actions[1]]},{actions:[{...actions[0],surprise:'x'},actions[1]]},
  {actions:[...actions,{kind:'pay',to:sender,amount:2}]},{actions:[...actions,{kind:'other'}]},
  {actions:Array(33).fill(actions[0])},{actions:[actions[0],,actions[1]]}
 ])assert.throws(()=>paymentOrder(sender,{...tx,...patch}))
 const checked=paymentOrder(sender,tx).body
 actions[0].amount=10000
 assert.equal(checked.actions[0].amount,1)
 const receipt={kind:'bundle',results:checked.actions,paidWEE:130,bonusWEE:0,amount:1250001}
 assert.ok(matchesReceipt(receipt,checked))
 assert.ok(!matchesReceipt({...receipt,results:actions},checked))
})
test('The mobile signer only accepts the explicit two-owner and equal-split templates',()=>{
 const policy=pairPolicy(sender,a,10000)
 const tx={...base,kind:'vaultCreate',amount:100,policy}
 assert.equal(paymentOrder(sender,tx).unitsWEE,100)
 for(const patch of [{threshold:1},{owners:[sender,sender]},{guardians:[b]},{limit:0},{inactivity:10}]){
  assert.throws(()=>paymentOrder(sender,{...tx,policy:{...policy,...patch}}))
 }
 const p=splitProgram(a,b)
 assert.deepEqual(verifySplit(p),p)
 assert.deepEqual(splitEffects(p,101),[{to:a,amount:50},{to:b,amount:51}])
 const bad=structuredClone(p)
 bad[1][2]=3
 assert.throws(()=>verifySplit(bad))
 assert.throws(()=>verifySplit([...p,['pay',2,b]]))
 assert.throws(()=>paymentOrder(sender,{...base,kind:'moduleRun',ref,spendLimit:110,version:3,args:[100]}))
})
test('Clock checks the release schedule and pre-funds the entire order',()=>{
 const data=new FormData()
 for(const [k,v] of Object.entries({peer:a,units:'2.01',count:'3',minutes:'10',start:new Date(Date.now()+120000).toISOString()}))data.append(k,v)
 const body=orderFromForm({account:{address:sender,nonce:0}},'schedule',data)
 assert.equal(body.interval,600000)
 assert.equal(paymentOrder(sender,body).unitsWEE,6030000)
 for(const patch of [{count:121},{count:0},{interval:59999},{amount:1e12},{to:sender}])assert.throws(()=>paymentOrder(sender,{...body,...patch}))
 const cancel={...base,kind:'cancel',ref}
 const received={kind:'cancel',ref,to:sender,paidWEE:65,bonusWEE:0,amount:40,vestedWEE:60,beneficiary:b}
 const quote={to:sender,remaining:100,amount:80,schedule:{to:b,amount:20}}
 assert.equal(matchesReceipt(received,cancel,quote),true)
 for(const patch of [{to:b},{beneficiary:a},{amount:39},{amount:41,vestedWEE:59}]){
  assert.equal(matchesReceipt({...received,...patch},cancel,quote),false)
 }
})
test('Asset units never masquerade as liquid KIWI, fees and simultaneous staking remain distinct',()=>{
 const event={kind:'assetSend',actor:sender,from:sender,to:a,amount:105,symbol:'EXM',decimals:2,paidWEE:65,bonusWEE:0,ref,
  staking:{payments:[{address:a,amountWEE:4}]}}
 const from=transactionInfo({event},sender)
 const to=transactionInfo({event},a)
 assert.deepEqual([from.amount,from.net,from.token],[null,-65,{sign:-1,amountText:'1,05 EXM'}])
 assert.deepEqual([to.amount,to.net,to.token],[null,4,{sign:1,amountText:'1,05 EXM'}])
 assert.ok(!to.onlyStake)
 assert.equal(transactionInfo({event:{...event,symbol:'KIWI'}},a).token,undefined)
 assert.equal(transactionInfo({event:{...event,sponsor:b}},sender).net,0)
})
test('Relay and each signer pay only their own batch fees, even across repeated rows',()=>{
 const row=(from,to,amount,n)=>({kind:'pay',id:n.repeat(64),ref:n.repeat(64),from,to,amount,paidWEE:65})
 const results=[row(a,b,130,'1'),row(b,a,160,'2'),row(a,sender,20,'3')]
 const event={kind:'batch',actor:sender,results,amount:310,feesWEE:195,paidWEE:260,bonusWEE:0}
 for(const [who,net,fee,amount,n] of [[a,-120,130,10,3],[b,-95,65,30,2],[sender,-45,65,20,1]]){
   const info=transactionInfo({event},who)
   assert.deepEqual([info.net,info.fee,info.amount,info.rows.length],[net,fee,amount,n])
 }
 for(const patch of [{feesWEE:260},{amount:300},{sponsor:b},{actor:a},{results:[results[0],results[0],results[2]]}]){
   assert.equal(transactionInfo({event:{...event,...patch}},a).net,null)
 }
})
test('A funded sponsor reserve is never paid again from a liquid balance',()=>{
 const event={kind:'pay',actor:sender,sponsor:b,to:a,amount:500,paidWEE:65,bonusWEE:0}
 for(const [who,net] of [[sender,-500],[a,500],[b,0]]){
   const info=transactionInfo({event},who)
   assert.deepEqual([info.net,info.fee],[net,0])
   assert.ok(info.fields.some(([name,v])=>name==='Parrain'&&v===b))
 }
})
