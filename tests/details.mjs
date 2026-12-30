import test from 'node:test'
import assert from 'node:assert/strict'
import {transactionInfo} from '../dist/v24/details.js'
import {movement} from '../dist/v24/rpc.js'

const actor = 'kc'+'a'.repeat(64),recipient = 'kc'+'b'.repeat(64),author = 'kc'+'c'.repeat(64)
const transfer = {kind:'call',operation:'transfer',recipient,author,amount:1_000_000,version:2,cost:6,paidWEE:91,bonusWEE:2}
function details(event,owner = actor) {
  const block = {event:{actor,paidWEE:65,bonusWEE:0,...event}}
  const model = transactionInfo(block,owner)
  assert.equal(model.net,movement(block,owner))
  assert.equal(model.direction,model.net>0?'in':model.net<0?'out':'neutral')
  assert.ok(model.fields.every(row=>row.length===2 && row.every(v=>typeof v==='string')))
  return model
}

test('Devnet funding has no sender and charges no fee',()=>{
  const value = details({kind:'fund',paidWEE:0,amount:100_000_000})
  assert.equal(value.title,'Crédit initial')
  assert.equal(value.from,null)
  assert.equal(value.to,actor)
  assert.equal(value.net,100_000_000)
  assert.equal(value.amount,value.net)
  assert.equal(value.fee,0)
})

test('Transfer receipt distinguishes sender, recipient and Compute author',()=>{
  const sent = details(transfer),received = details(transfer,recipient),bonus = details(transfer,author)
  assert.deepEqual([sent.title,sent.from,sent.to,sent.amount,sent.net,sent.fee,sent.reward],
    ['Envoi',actor,recipient,1_000_000,-1_000_091,91,0])
  assert.deepEqual([received.title,received.from,received.to,received.amount,received.net,received.fee,received.reward],
    ['Réception',actor,recipient,1_000_000,1_000_000,0,0])
  assert.deepEqual([bonus.title,bonus.from,bonus.to,bonus.amount,bonus.net,bonus.fee,bonus.reward],
    ['Prime Compute',actor,author,null,2,0,2])
  assert.deepEqual(sent.fields,[['Programme Compute','#2'],['Coût de calcul','6 unités']])
  for (const owner of [actor,recipient]) {
    const alias = details({...transfer,author:owner},owner)
    assert.equal(alias.reward,2)
    assert.equal(alias.amount,1_000_000)
    assert.equal(alias.net,owner===actor?-1_000_089:1_000_002)
  }
  assert.equal(details({...transfer,recipient:'kc:treasury'}).to,'kc:treasury')
})

test('Multiple payouts report only the share credited or paid to other accounts',()=>{
  const batch = {kind:'call',operation:'cascade',amount:120,recipients:[actor,recipient,recipient],values:[30,65,25]}
  assert.equal(details(batch).amount,90)
  assert.equal(details(batch).to,recipient)
  assert.equal(details(batch,recipient).amount,90)
  const tide = {kind:'tide',amount:100,payees:[recipient,author,'kc:treasury'],paid:[75,25,0]}
  assert.equal(details(tide).to,null)
  assert.equal(details(tide,recipient).amount,75)
  assert.equal(details(tide,author).amount,25)
  const join = {kind:'join',amount:100,participants:[recipient,author,actor],refunds:[60,40]}
  assert.equal(details(join,recipient).title,'Remboursement')
  assert.equal(details(join,recipient).amount,60)
  assert.equal(details(join,author).amount,40)
})

test('Liquid balance excludes the nominal value of pending operations and notes',()=>{
  for (const kind of ['pip','pipVote','shieldPay','allow']) {
    const value = details({kind,amount:1400})
    assert.equal(value.amount,null)
    assert.equal(value.net,-65)
  }
  const approval = {kind:'shieldApprove',settled:true,amount:1400,to:recipient}
  assert.equal(details(approval).amount,null)
  assert.equal(details(approval,recipient).amount,1400)
  assert.equal(details(approval,recipient).from,null)
  assert.equal(details({...approval,settled:false},recipient).amount,null)
  assert.equal(details({kind:'bond',amount:120}).net,-185)
  const cash = details({kind:'unbond',amount:30})
  assert.equal(cash.amount,30)
  assert.equal(cash.net,-35)
  assert.equal(cash.to,actor)
  const proposal = details({kind:'proposal',operation:'transfer',version:2,priorCost:8,cost:6})
  assert.equal(proposal.amount,null)
  assert.equal(proposal.net,-65)
  assert.equal(proposal.fields[1][1],'8 → 6 unités')
})

test('Malformed or unsupported receipts never invent values or echo untrusted labels',()=>{
  for (const event of [{kind:'unknown'},{...transfer,recipient:'bad'},{...transfer,amount:1.9},{kind:'call',operation:'<bad>'}]) {
    const model = details(event)
    for (const key of ['net','amount','fee','reward','from','to']) assert.equal(model[key],null)
  }
  for (const name of ['constructor','__proto__','<bad>']) {
    const value = details({kind:'proposal',operation:name,status:name,version:name})
    assert.ok(!JSON.stringify(value).includes(name))
  }
})

test('Season budgets are held outside the game balance, spend only credits earmarked for the player',()=>{
 const pool=details({kind:'seasonPool',amount:1200})
 assert.deepEqual([pool.title,pool.net,pool.amount],['Budget de jeux',-1265,1200])
 assert.equal(details({kind:'seasonTask',amount:500,operation:'transfer'}).net,-565)
 for(const kind of ['seasonPlay','seasonConfirm']){
  const action=details({kind})
  assert.equal(action.net,-65)
  assert.equal(action.amount,null)
 }
 const action={kind:'seasonPay',amount:300,recipient}
 const player=details(action,recipient),game=details(action)
 assert.deepEqual([player.from,player.to,player.amount,player.net,player.fee],[actor,recipient,300,300,0])
 assert.deepEqual([game.amount,game.net,game.budgetPay,game.fee],[null,-65,300,65])
 assert.equal(details({kind:'seasonClaim',amount:500}).net,435)
})
test('Harvest reports only the prizes and refunds posted to each wallet including an unrelated beneficiary',()=>{
 const season={number:1,harvest:true,settlements:[
   {sponsor:recipient,winner:author,amount:110,deferred:false},
   {sponsor:recipient,winner:null,amount:340,deferred:false},
   {sponsor:author,winner:null,amount:30,deferred:true}],
   refunds:[{recipient:author,amount:80,deferred:false}]}
 let action={kind:'seasonPlay',season}
 const unrelated=details(action,author)
 assert.deepEqual(unrelated.harvest,{prize:110,refund:80,deferred:30})
 assert.equal(unrelated.net,190)
 assert.equal(unrelated.onlyHarvest,true)
 assert.equal(unrelated.from,null)
 assert.equal(unrelated.to,author)
 assert.equal(details(action,recipient).title,'Remboursement')
 assert.equal(details(action,recipient).net,340)
 action={...transfer,season}
 const bonus=details(action,author)
 assert.equal(bonus.net,192)
 assert.equal(bonus.reward,2)
 assert.equal(bonus.amount,null)
 const got=details(action,recipient)
 assert.equal(got.amount,1_000_000)
 assert.equal(got.net,1_000_340)
 assert.equal(got.harvest.refund,340)
 assert.equal(got.onlyHarvest,false)
 assert.equal(details({...action,season:{...season,refunds:[{amount:-200,recipient:actor}]}}).net,null)
})
test('If event totals disagree with settled records, keep the confirmed delta and withhold the breakdown',()=>{
 const value=transactionInfo({event:{...transfer,actor}},actor,578)
 assert.equal(value.net,578)
 assert.equal(value.amount,null)
 assert.equal(value.reward,null)
 assert.equal(value.direction,'in')
})

test('Deferred Compute belongs to the author but changes liquid balance only when released',()=>{
 const defer={...transfer,rewardDeferred:true}
 assert.equal(details(defer,author).net,0)
 assert.equal(details(defer,author).deferred,2)
 assert.equal(details(defer,author).reward,0)
 const same=details({...defer,recipient:author},author)
 assert.equal(same.net,1_000_000)
 assert.equal(same.deferred,2)
 const next=details({...transfer,releasedWEE:4})
 assert.equal(next.amount,1_000_000)
 assert.equal(next.net,-1_000_087)
 assert.equal(next.released,4)
})

test('An issuance credits the beneficiary without debiting the authority',()=>{
  const chainId='kiwi-devnet-1',day=20_000
  const body={kind:'mint',chainId,nonce:3,day,amount:10_000_000_000,recipient}
  const block={chainId,timestamp:day*86400000+1,tx:{body,publicKey:actor.slice(2)},
    event:{kind:'mint',operation:'mint',day,actor,recipient,amount:body.amount,paidWEE:0,bonusWEE:0}}
  const received=transactionInfo(block,recipient)
  assert.deepEqual([received.title,received.from,received.to,received.fee,received.net,received.amount],
    ['Émission',null,recipient,0,body.amount,body.amount])
  const issuer=transactionInfo(block,actor)
  assert.deepEqual([issuer.title,issuer.direction,issuer.net,issuer.amount,issuer.issuedWEE],
    ['Émission','neutral',0,null,body.amount])
  assert.equal(movement(block,author),0)
  assert.equal(transactionInfo(block,recipient,body.amount-1).title,'Transaction')
  for(const diff of [{recipient:author},{amount:1},{day:day+1},{operation:'fund'},{paidWEE:1},{bonusWEE:1}])
    assert.equal(movement({...block,event:{...block.event,...diff}},recipient),null)
  for(const diff of [{amount:-1},{amount:0},{amount:.3},{amount:body.amount+1},{recipient:actor},
    {recipient:'kc:treasury'},{recipient:'kc'+'0'.repeat(64)}]){
    const bad={...block,event:{...block.event,...diff},tx:{...block.tx,body:{...body,...diff}}}
    assert.equal(movement(bad,recipient),null)
  }
  block.event.season={harvest:true,settlements:[{amount:60,winner:recipient,deferred:false}],refunds:[]}
  const harvested=transactionInfo(block,recipient)
  assert.equal(harvested.net,body.amount+60)
  assert.equal(harvested.amount,body.amount)
})

test('Staking settlement is displayed without attributing an unrelated operation to the wallet',()=>{
 const stake={payments:[{address:recipient,amountWEE:77}]}
 const single=details({kind:'bond',amount:1_000_000,staking:stake},recipient)
 assert.deepEqual([single.title,single.net,single.amount,single.stakePaid,single.fee],['Versement de staking',77,null,77,0])
 const mixed=details({...transfer,staking:stake},recipient)
 assert.deepEqual([mixed.title,mixed.net,mixed.amount,mixed.stakePaid],['Réception',1_000_077,1_000_000,77])
})
