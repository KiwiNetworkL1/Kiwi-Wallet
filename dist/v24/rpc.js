import {validPosition} from './positions.js'
import {objectives,splitJoin,noteRef,earned} from './extra.js'
import {actions,assetSymbol,transferExtras,paymentOrder,matchesReceipt,walletAddress,timeOK,verifySplit,splitEffects} from './actions.js'
import {canonical} from './vault.js'
import {seedPayload,seedKinds,seedName,seedPrice,seedFee} from './seeds.js'
// Main wallet and Seeds always use Devnet. A second, explicitly scoped path
// handles the Testnet staking sheet without changing the wallet default.
const origin = 'https://scan.kiwinetwork.org'
const chain = 'kiwi-devnet-1'
const maxWEE = 1_000_000_000_000
const pageSize = 25
const signatureFee = 65
const unitCost = 4
const rewardLimit = 10_000
const hex = s => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s)
const wallet = s => typeof s === 'string' && /^kc[a-f0-9]{64}$/.test(s)
const address = s => wallet(s) || s === 'kc:treasury'
const uint = n => Number.isSafeInteger(n) && n >= 0
const amount = n => uint(n) && n <= maxWEE
const record = x => x !== null && typeof x === 'object' && !Array.isArray(x)
const exact = (obj,keys) => record(obj) && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj,k))

function failure(code,uncertain = false) {
  return Object.assign(new Error(code),{code,uncertain})
}
function requireValue(ok,code = 'INVALID_RESPONSE') {
  if (!ok) throw failure(code)
}

// Parse a decimal string as whole WEE. No floating-point rounding or
// locale-dependent thousands separators are allowed in a signed amount.
export function parseAmount(text) {
  requireValue(typeof text === 'string' && text.length <= 64,'AMOUNT')
  const s = text.trim()
  requireValue(/^(?:\d+(?:[.,]\d{1,6})?|[.,]\d{1,6})$/.test(s),'AMOUNT')
  const [whole,fraction = ''] = s.split(/[.,]/)
  const wee = Number((whole || '0') + fraction.padEnd(6,'0'))
  requireValue(amount(wee) && wee > 0,'AMOUNT')
  return wee
}

async function request(path,signal,body) {
  const write = body !== undefined
  if (signal?.aborted) throw new DOMException('Aborted','AbortError')
  const ctrl = new AbortController()
  const cancel = () => ctrl.abort()
  signal?.addEventListener('abort',cancel,{once:true})
  const timer = setTimeout(cancel,write ? 30000 : 15000)
  try {
    let reply, data
    try {
      reply = await fetch(origin+path,{
        method:write ? 'POST' : 'GET', signal:ctrl.signal, credentials:'omit',
        redirect:'error', referrerPolicy:'no-referrer', cache:'no-store',
        ...(write ? {headers:{'Content-Type':'application/json'},body} : {})
      })
      data = await reply.json()
    } catch (error) {
      if (signal?.aborted) {
        const aborted = new DOMException('Aborted','AbortError')
        aborted.uncertain = write
        throw aborted
      }
      const code = ctrl.signal.aborted ? 'TIMEOUT' : error instanceof SyntaxError ? 'INVALID_RESPONSE' : 'NETWORK'
      throw failure(code,write)
    }
    if (!reply.ok) {
      const code = typeof data?.error === 'string' && /^[A-Z_]{1,48}$/.test(data.error) ? data.error : 'INVALID_RESPONSE'
      const error = failure(code,write && (reply.status >= 500 || code === 'INVALID_RESPONSE'))
      error.status = reply.status
      throw error
    }
    if (!record(data) || data.error !== undefined) throw failure('INVALID_RESPONSE',write)
    return data
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort',cancel)
  }
}

function checkAccount(a,expected) {
  requireValue(record(a) && a.address === expected && amount(a.balanceWEE) && uint(a.nonce) && typeof a.funded === 'boolean')
}
const testChain='kiwi-testnet-1'
const stakingFields=['stakeWEE','serviceWEE','refundWEE','paidWEE','pendingWEE','deferredWEE']
function rewards(data,stake,reservedWEE) {
  if(data==null)return undefined
  requireValue(record(data)&&stakingFields.every(k=>uint(data[k])))
  const result=Object.fromEntries(stakingFields.map(k=>[k,data[k]]))
  if(data.withdrawableWEE!==undefined||data.validatorMinWEE!==undefined){
    const {validatorMinWEE,withdrawableWEE}=data
    requireValue(amount(validatorMinWEE)&&amount(withdrawableWEE)&&
      withdrawableWEE===Math.max(0,(stake?.amount??0)-Math.max(validatorMinWEE,reservedWEE)))
    Object.assign(result,{validatorMinWEE,withdrawableWEE})
  }
  if(data.delegation!==undefined){
    const d=data.delegation
    requireValue(d===null||walletAddress(d.to)&&uint(d.bps)&&d.bps>0&&d.bps<=10000&&uint(d.from)&&uint(d.through)&&d.from<=d.through)
    result.delegation=d
  }
  if(data.fractionScale==='1'+'0'.repeat(27)&&typeof data.fractionAtoms==='string'&&/^\d{1,27}$/.test(data.fractionAtoms))result.fractionAtoms=data.fractionAtoms
  return result
}
function checkHead(snapshot,expected=chain) {
  requireValue(snapshot.network === (expected===chain?'Devnet':'Testnet') && snapshot.chainId === expected,'CHAIN')
  requireValue(uint(snapshot.height) && hex(snapshot.head))
}

// This read never sends an address, fetches history or authorizes a write.
export async function latestHead(signal,test=false) {
  const tip = await request(test?'/api/testnet/head':'/api/devnet/head',signal)
  checkHead(tip,test?testChain:chain)
  return {height:tip.height,head:tip.head}
}

// Only the first-run screen needs a public, address-free read. Once unlocked
// the account snapshot already carries the season at that same height.
export async function welcomeSeason(signal) {
  const data = await request('/api/devnet/seasons',signal)
  requireValue(data.network === 'Devnet' && data.chainId === chain && uint(data.height),'CHAIN')
  return data.current
}

function quote(live) {
  requireValue(Array.isArray(live.functions))
  const candidates = live.functions.filter(f => f?.id === 'transfer')
  requireValue(candidates.length === 1)
  const f = candidates[0]
  const next = f.pending ?? f
  requireValue(f.referenceCost === 8 && uint(f.version) && f.version > 0 && uint(f.cost) && f.cost <= f.referenceCost)
  requireValue(uint(f.calls) && uint(next.cost) && next.cost > 0 && uint(next.version))
  requireValue(next.author === null || wallet(next.author))
  if (next !== f) {
    // At H+1 the pending program activates before execution and calls reset.
    requireValue(next.activation === live.height+1 && next.version === f.version+1 && next.cost < f.cost && wallet(next.author))
  }
  const rewarded = next.author && (next !== f || f.calls < rewardLimit)
  const basis = next.rewardBaseCost ?? f.referenceCost
  requireValue(uint(basis) && basis <= f.referenceCost && basis >= next.cost)
  if(next.rewardBaseCost!==undefined){
    requireValue(next.author && basis>next.cost && (next===f || basis===f.cost))
  }
  const rewardWEE = rewarded ? basis-next.cost : 0
  if (f.nextBonusWEE!==undefined) requireValue(f.nextBonusWEE===rewardWEE)
  return {version:next.version,feeWEE:signatureFee+unitCost*next.cost+rewardWEE,rewardWEE,author:next.author}
}

// Display only. The first page pins the registry height for subsequent batches.
// No label returned here participates in choosing the destination of a payment.
export async function primarySeeds(addresses,signal) {
  const unique = [...new Set(addresses.filter(a=>wallet(a) && a!=='kc'+'0'.repeat(64)))]
  const names = new Map(), labels = new Set()
  let first
  for(let i=0;i<unique.length;i+=64){
    const batch = unique.slice(i,i+64)
    const pin = first ? '&height='+first.height : ''
    const data = await request('/api/devnet/seeds?addresses='+batch.join(',')+pin,signal)
    checkHead(data)
    first ??= data
    requireValue(data.height===first.height && data.head===first.head,'HEAD_CHANGED')
    requireValue(record(data.primary))
    for(const a of batch){
      if(!Object.hasOwn(data.primary,a))continue
      const label = data.primary[a]
      requireValue(seedName(label) && !labels.has(label))
      labels.add(label)
      names.set(a,label+'.kiwi')
    }
  }
  return names
}

export async function lookupSeed(name,signal) {
  requireValue(seedName(name),'SEED_INVALID')
  const result = await request('/api/devnet/seeds?name='+name,signal)
  checkHead(result)
  requireValue(result.name === name)
  requireValue(result.priceWEE === seedPrice && result.feeWEE === seedFee,'SEED_PRICE')
  requireValue(!result.reserved,'SEED_RESERVED')
  const {seed} = result
  if (seed === null) return null
  requireValue(seed?.name === name && wallet(seed.owner) && typeof seed.primary === 'boolean')
  return {name,owner:seed.owner,primary:seed.primary,head:result.head}
}

export async function snapshot(owner,{signal,before,withBalances=false,withAssets=false,withPortfolio=false,depth=1} = {}) {
  requireValue(address(owner),'ADDRESS')
  requireValue(before == null || (uint(before) && before > 0 && before < 1e15),'INVALID_ARGS')
  const cursor = before == null ? '' : '&before='+before
  const data = await request('/api/devnet/accounts/'+owner+'?limit='+pageSize+cursor+(withBalances?'&balances=1':'')+(withAssets?'&assets=1':''),signal)
  checkHead(data)
  const {height,head,account,blocks,reservedWEE,stake} = data
  checkAccount(account,owner)
  requireValue(stake === null || (record(stake) && stake.type === 'stake' && stake.owner === owner && amount(stake.amount)))
  requireValue(amount(reservedWEE) && reservedWEE <= (stake?.amount ?? 0))
  requireValue(Array.isArray(blocks) && blocks.length <= pageSize)
  let prior = before ?? Infinity
  for (const b of blocks) {
    requireValue(b?.chainId === chain && b.tx?.body?.chainId === chain,'CHAIN')
    requireValue(uint(b.height) && b.height > 0 && b.height <= height && b.height < prior)
    requireValue(hex(b.hash) && (b.height !== height || b.hash === head) && uint(b.timestamp) && b.timestamp < 8640000000000000)
    requireValue(b.event?.height === b.height && hex(b.event.id) && wallet(b.event.actor))
    requireValue(b.event.kind === b.tx.body.kind && typeof b.event.kind === 'string' && b.event.actor === 'kc'+b.tx.publicKey)
    requireValue(uint(b.event.paidWEE) && uint(b.event.bonusWEE))
    if (b.event.kind==='mint') requireValue(validIssuance(b))
    prior = b.height
  }
  const [live,positions]=await Promise.all([
    request('/api/compute/live?height='+height+'&limit=1',signal),
    withPortfolio&&data.v2===true?portfolioAt({height,head,account},signal,depth).catch(e=>{
      if(e.name==='AbortError')throw e
      return {unavailable:true,items:[],depth,nextBefore:null}
    }):undefined
  ])
  checkHead(live)
  requireValue(live.height === height && live.head === head,'HEAD_CHANGED')
  const result={height,head,account,blocks,transfer:quote(live),reservedWEE,stake}
  const sap=live.functions.find(f=>f.id==='sap')
  if(sap?.referenceCost===26){
    const program=sap.pending??sap
    if(uint(program.cost)&&program.cost>0&&program.cost<=26&&uint(sap.nextBonusWEE)&&sap.nextBonusWEE<=26-program.cost){
      result.sapCost={fee:65+4*program.cost+sap.nextBonusWEE,bonus:sap.nextBonusWEE,cost:program.cost,author:program.author}
    }
  }
  if(Object.hasOwn(objectives,data.objective))result.objective=data.objective
  if(positions){
    result.portfolio=positions
  }
  if(data.v2===true){
    result.v2=true
    if(uint(data.v2From))result.v2From=data.v2From
    if(withAssets&&data.assets!==undefined){
      requireValue(Array.isArray(data.assets)&&data.assets.length<=50)
      const seen=new Set()
      result.assets=data.assets.map(({ref,symbol,decimals,balance,transferable})=>{
        requireValue(hex(ref)&&!seen.has(ref)&&assetSymbol(symbol)&&uint(decimals)&&decimals<=6&&
          amount(balance)&&typeof transferable==='boolean')
        seen.add(ref)
        return {ref,symbol,decimals,balance,transferable}
      })
    }
  }
  if(data.staking!=null)result.staking=rewards(data.staking,stake,reservedWEE)
  if(amount(data.deferredComputeWEE))result.deferredComputeWEE=data.deferredComputeWEE
  // Optional read-only explorer data. Never modify the signed block records
  // or use displayed historical amounts to construct a transfer.
  if(record(data.season)) result.season = data.season
  if(live.economy?.active){
    requireValue(live.economy.grantWEE===100_000_000&&uint(live.economy.grantsLeft))
    result.grantAvailable=live.economy.grantsLeft>0
  }
  if(withBalances){
    const t=data.totals
    if(record(t) && [t.transactions,t.receivedWEE,t.sentWEE,t.feesWEE].every(uint) &&
       t.transactions>=blocks.length && t.transactions<=height &&
       t.receivedWEE-t.sentWEE===account.balanceWEE){
      result.totals={transactions:t.transactions,receivedWEE:t.receivedWEE,sentWEE:t.sentWEE,feesWEE:t.feesWEE}
    }
    const rows=data.balances
    if(Array.isArray(rows) && rows.length===blocks.length &&
       rows.every((r,i)=>amount(r?.balanceWEE) && r.height===blocks.at(-i-1).height) &&
       (before!=null || !rows.length || rows.at(-1).balanceWEE===account.balanceWEE)){
      result.balances=rows.map(({height,balanceWEE})=>({height,balanceWEE}))
    }
  }
  return result
}

// Exactly one attempt. On a transport error the signed request may already
// have reached the node. Refresh the account before asking for a new action.
export async function submit(envelope,{signal,expectedHead,expectedFee,expectedBonus,expectedHeight,expectedBalance,expectedAction,network=chain} = {}) {
  requireValue(exact(envelope,['body','publicKey','signature']),'INVALID_ARGS')
  const {body,publicKey,signature} = envelope
  requireValue(hex(publicKey) && typeof signature === 'string' && /^[a-f0-9]{128}$/.test(signature),'AUTH')
  requireValue((network===chain||network===testChain)&&body?.chainId===network,'CHAIN')
  const stakeAction=['bond','unbond','allow','pipVote'].includes(body.kind)
  const advanced=actions.includes(body.kind)
  if(advanced||stakeAction||network===testChain)requireValue(hex(expectedHead)&&uint(expectedHeight)&&amount(expectedFee)&&amount(expectedBonus),'INVALID_ARGS')
  const actor = 'kc'+publicKey
  const fields = ['kind','chainId','nonce']
  requireValue(uint(body.nonce),'INVALID_ARGS')
  if (advanced) {
    const order=paymentOrder(actor,body)
    requireValue(order.fee===expectedFee&&expectedBonus===(body.kind==='pip'?expectedAction?.bonus:0)&&body.validUntil>Date.now(),'INVALID_ARGS')
    if(['refund','collect','cancel'].includes(body.kind))requireValue(walletAddress(expectedAction?.to)&&amount(expectedAction.amount),'INVALID_ARGS')
  } else if (body.kind === 'fund') {
    requireValue(exact(body,fields),'INVALID_ARGS')
  } else if (stakeAction) {
    const extra=body.kind==='pipVote'?['ref']:body.kind==='allow'?['owner','amount']:['amount']
    requireValue(exact(body,[...fields,...extra]),'INVALID_ARGS')
    if(body.kind==='pipVote')requireValue(hex(body.ref),'INVALID_ARGS')
    else requireValue(amount(body.amount)&&(body.kind==='allow'?wallet(body.owner)&&body.owner!==actor:body.amount>0),'AMOUNT')
  } else if (seedKinds.includes(body.kind)) {
    requireValue(network===chain&&seedPayload(actor,body),'INVALID_ARGS')
  } else {
    requireValue(body.kind === 'call' && body.operation === 'transfer' && uint(body.version) && body.version > 0,'INVALID_ARGS')
    const extras=transferExtras(body)
    requireValue(exact(body,[...fields,'operation','version','recipient','args',...Object.keys(extras)]),'INVALID_ARGS')
    if(Object.keys(extras).length){
      requireValue(hex(expectedHead)&&uint(expectedHeight)&&amount(expectedFee)&&amount(expectedBonus),'INVALID_ARGS')
      requireValue(timeOK(extras.validUntil)&&extras.validUntil>Date.now(),'REQUEST_EXPIRED')
      requireValue(extras.maxFeeWEE===expectedFee,'FEE_LIMIT')
    }
    requireValue(address(body.recipient) && body.recipient!=='kc'+'0'.repeat(64) && body.recipient !== actor,'RECIPIENT')
    requireValue(Array.isArray(body.args) && body.args.length === 1 && amount(body.args[0]) && body.args[0] > 0,'AMOUNT')
  }
  requireValue(expectedHead === undefined || hex(expectedHead),'HEAD_CHANGED')
  const pin = expectedHead ? '?head='+expectedHead : ''
  const wire=JSON.stringify(envelope)
  const data=new TextEncoder().encode(canonical(JSON.parse(wire)))
  const digest=await crypto.subtle.digest('SHA-256',data)
  const expectedId=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
  const {event,account,hash,timestamp} = await request((network===chain?'/api/devnet/tx':'/api/testnet/tx')+pin,signal,wire)
  try {
    checkAccount(account,actor)
    requireValue(hex(hash) && account.nonce === body.nonce+1 && record(event) && hex(event.id))
    requireValue(event.kind === body.kind && event.actor === actor && uint(event.height) && event.height > 0)
    requireValue(amount(event.paidWEE) && amount(event.bonusWEE) && event.id===expectedId)
    if(expectedBalance!==undefined)requireValue(account.balanceWEE===expectedBalance)
    if(expectedHeight!==undefined)requireValue(event.height===expectedHeight)
    if(expectedFee!==undefined)requireValue(event.paidWEE===expectedFee)
    if(expectedBonus!==undefined)requireValue(event.bonusWEE===expectedBonus)
    if (advanced)requireValue(matchesReceipt(event,body,expectedAction))
    else if (body.kind === 'fund') requireValue(account.funded && event.amount === 100_000_000 && event.paidWEE === 0 && event.bonusWEE===0)
    else if (stakeAction) {
      requireValue(event.operation===body.kind&&event.paidWEE===65&&event.bonusWEE===0)
      if(body.kind==='pipVote')requireValue(event.ref===body.ref)
      else requireValue(event.amount===body.amount&&(body.kind==='allow'?event.owner===body.owner:amount(event.locked)))
    } else if (seedKinds.includes(body.kind)) {
      requireValue(event.operation === body.kind && event.name === body.name && event.paidWEE === seedFee && event.bonusWEE === 0)
      if (body.kind === 'seedClaim') requireValue(event.priceWEE === seedPrice)
      if (body.kind === 'seedTransfer') requireValue(event.recipient === body.recipient)
    } else requireValue(event.operation === 'transfer' && event.version === body.version &&
      event.amount === body.args[0] && event.recipient === body.recipient)
  } catch {
    throw failure('INVALID_RESPONSE',true)
  }
  return {event,account,hash,...(timeOK(timestamp)?{timestamp}:{})}
}

// A harvest may settle several tasks and return unspent budgets in a
// completely unrelated transaction. A deferred payout remains in escrow.
export function harvestCredits(event,owner) {
  const s=event?.season
  if(s?.harvest!==true)return undefined
  if(!Array.isArray(s.settlements)||!Array.isArray(s.refunds))return null
  const result={prize:0,refund:0,deferred:0}
  function add(row,to,field){
    if(!wallet(to)||typeof row.deferred!=='boolean'||!amount(row.amount))return false
    if(to===owner)result[row.deferred?'deferred':field]+=row.amount
    return true
  }
  for(const task of s.settlements) {
    if(!record(task)||!add(task,task.winner??task.sponsor,task.winner?'prize':'refund'))return null
  }
  for(const pool of s.refunds){
    if(!record(pool)||!add(pool,pool.recipient,'refund'))return null
  }
  if(!Object.values(result).every(uint))return null
  return result
}

// Issuance is read-only here. Reconcile the receipt against the signed
// request before showing an amount. The issuer does not spend the grant.
function validIssuance(block) {
  const e=block.event, body=block.tx?.body
  return body?.kind==='mint' && body.chainId===chain && block.chainId===chain &&
    e.actor==='kc'+block.tx.publicKey && e.operation==='mint' &&
    wallet(e.recipient) && e.recipient!==e.actor && e.recipient!=='kc'+'0'.repeat(64) &&
    e.recipient===body.recipient && e.amount===body.amount &&
    amount(e.amount) && e.amount>0 && e.amount<=10_000_000_000 &&
    e.paidWEE===0 && e.bonusWEE===0 && uint(e.day) && e.day===body.day &&
    uint(block.timestamp) && e.day===Math.floor(block.timestamp/86400000)
}

// Fees from sponsored reserves have already left the sponsor's liquid
// balance. A batch reports the total paid by the relay AND the payers.
export function accountFee(e,owner){
  if(e.sponsor!==undefined){
    if(!walletAddress(e.sponsor)||e.sponsor===e.actor||
      !['pay','refund','bundle','assetSend','collect','moduleRun'].includes(e.kind))return null
    return 0
  }
  if(e.kind!=='batch')return owner===e.actor?e.paidWEE:0
  const rows=e.results,refs=new Set()
  if(!Array.isArray(rows)||rows.length<1||rows.length>16||e.bonusWEE!==0||
    e.feesWEE!==rows.length*signatureFee||e.paidWEE!==signatureFee+e.feesWEE)return null
  let fee=owner===e.actor?signatureFee:0,sum=0
  for(const r of rows){
    if(r?.kind!=='pay'||r.from===e.actor||!walletAddress(r.from)||!walletAddress(r.to)||r.from===r.to||
      r.paidWEE!==signatureFee||!amount(r.amount)||r.amount===0||!hex(r.id)||r.id!==r.ref||refs.has(r.id))return null
    refs.add(r.id)
    sum+=r.amount
    if(r.from===owner)fee+=signatureFee
  }
  return sum===e.amount?fee:null
}

// Net change to *spendable* balance. Escrow and note-to-note movements
// stay off the liquid balance until the holder actually receives a credit.
export function movement(block,owner) {
  const e = block?.event
  if (!record(e) || !address(owner) || !wallet(e.actor) || !amount(e.paidWEE) ||
    !amount(e.bonusWEE) || e.bonusWEE > e.paidWEE || (e.bonusWEE && !wallet(e.author))) return null
  if(e.rewardDeferred!==undefined&&(e.rewardDeferred!==true||e.author===e.actor||!e.bonusWEE))return null
  if(e.releasedWEE!==undefined&&!amount(e.releasedWEE))return null
  const fee=accountFee(e,owner)
  if(fee===null)return null
  let delta = (e.actor===owner?(e.releasedWEE??0):0) + (e.author === owner && !e.rewardDeferred ? e.bonusWEE : 0) - fee
  function credit(to,n) {
    if (!address(to) || !amount(n)) return false
    if (to === owner) delta += n
    return true
  }
  function debit(n) {
    if (!amount(n)) return false
    if (owner === e.actor) delta -= n
    return true
  }
  function distribute(to,values) {
    if (!Array.isArray(to) || !Array.isArray(values) || !to.length || to.length > 8 || to.length !== values.length) return false
    let total = 0
    for (let i=0;i<to.length;i++) {
      if (!credit(to[i],values[i])) return false
      total += values[i]
    }
    return total === e.amount && debit(total)
  }
  const stake=stakingPayment(e,owner)
  if(stake===null)return null
  delta+=stake
  const paid=harvestCredits(e,owner)
  if(paid===null)return null
  if(paid)delta+=paid.prize+paid.refund
  switch (e.kind) {
    case 'batch':
      for(const row of e.results){
        if(row.from===owner)delta-=row.amount
        if(row.to===owner)delta+=row.amount
      }
      break
    case 'bundle':{
      // Only Wallet-native pay rows are projected as cash. Other kinds must
      // be reconciled from the confirmed balance history.
      const rows=e.results
      if(!Array.isArray(rows)||!rows.length||rows.length>32)return null
      let sum=0
      for(const r of rows){
        if(r?.kind!=='pay'||!walletAddress(r.to)||!credit(r.to,r.amount)||!r.amount)return null
        sum+=r.amount
      }
      if(sum!==e.amount||!debit(sum))return null
      break
    }
    case 'cover':case 'vaultCreate':case 'vaultDeposit':case 'sponsor':case 'pledge':case 'stream':case 'escrow':
      if(!debit(e.amount))return null
      break
    case 'settleCover':case 'vaultInherit':case 'vaultSpend':case 'vaultExecute':case 'resolve':
      if(e.amount!==undefined&&(!walletAddress(e.to)||!credit(e.to,e.amount)))return null
      break
    case 'moduleRun':case 'payBills':
      if(!Array.isArray(e.payments)||e.payments.length>4||!debit(e.amount))return null
      if(e.payments.some(p=>!walletAddress(p?.to)||!credit(p.to,p.amount))||
        e.payments.reduce((n,p)=>n+p.amount,0)!==e.amount)return null
      break
    case 'pollCreate':case 'pollVote':case 'pollClose':case 'delegateRewards':
    case 'vaultPropose':case 'vaultVote':case 'vaultRecover':case 'vaultVeto':case 'vaultHeartbeat':
    case 'oracleCreate':case 'oracleUpdate':case 'moduleCreate':case 'assetApprove':case 'assetSeal':
    case 'bill':case 'billCancel':case 'campaign':case 'tick':case 'shareReceipt':
      break
    case 'pay':case 'refund':
      if(!walletAddress(e.to)||!credit(e.to,e.amount)||!debit(e.amount))return null
      break
    case 'schedule':
      if(!walletAddress(e.to)||!debit(e.amount))return null
      break
    case 'collect':case 'cancel':
      if(!walletAddress(e.to)||!credit(e.to,e.amount))return null
      if(e.vestedWEE!==undefined&&(!walletAddress(e.beneficiary)||!credit(e.beneficiary,e.vestedWEE)))return null
      break
    case 'assetSend':case 'assetSpend':
      if(!walletAddress(e.from)||!walletAddress(e.to))return null
      break
    case 'assetCreate':case 'assetBurn':case 'assetMint':
      break
    case 'mint':
      if (!validIssuance(block) || !credit(e.recipient,e.amount)) return null
      break
    case 'seasonTask': case 'seasonPool':
      if (!debit(e.amount)) return null
      break
    case 'seasonPay':
      // This comes from the sponsor's escrow. The game pays only its fee.
      if (!wallet(e.recipient)||!credit(e.recipient,e.amount)) return null
      break
    case 'seasonPlay': case 'seasonConfirm':
      break
    case 'seasonClaim':
    case 'fund': case 'unbond': case 'shieldClose': case 'noteCash':
      if (!credit(e.actor,e.amount)) return null
      break
    case 'bond': case 'shield': case 'note': case 'rebound':
      if (!debit(e.amount)) return null
      break
    case 'call':
      if (e.operation === 'transfer') {
        if (!debit(e.amount) || !credit(e.recipient,e.amount)) return null
      } else if (['flow','cascade','reflex','sap'].includes(e.operation)) {
        if (e.recipients !== undefined || e.values !== undefined || e.amount !== undefined) {
          if (!distribute(e.recipients,e.values)) return null
        }
      } else return null
      break
    case 'invoicePay': case 'joinOpen':
      if (!debit(e.amount) || !credit(e.to,e.amount)) return null
      break
    case 'join':
      if (!Array.isArray(e.participants) || e.participants.at(-1) !== e.actor ||
        !distribute(e.participants.slice(0,-1),e.refunds)) return null
      break
    case 'tide':
      if (!distribute(e.payees,e.paid)) return null
      break
    case 'shieldApprove':
      if (typeof e.settled !== 'boolean' || (e.settled && !credit(e.to,e.amount))) return null
      break
    case 'seedClaim':
      if (!seedName(e.name) || !debit(e.priceWEE)) return null
      break
    case 'seedTransfer':
      if (!wallet(e.recipient) || !seedName(e.name)) return null
      break
    case 'seedPrimary':
      if (!seedName(e.name)) return null
      break
    case 'proposal': case 'sap': case 'invoice': case 'shieldPay':
    case 'roots': case 'allow': case 'pip': case 'pipVote': case 'pipCancel': case 'pipIndex':
      break
    default: return null
  }
  return Number.isSafeInteger(delta) && Math.abs(delta) <= maxWEE ? delta : null
}

// A pending credit or refund is not a liquid payment until settlement.
export function stakingPayment(event,owner){
  const s=event?.staking
  if(s===undefined||s?.payments===undefined)return 0
  if(!Array.isArray(s.payments))return null
  let total=0
  for(const row of s.payments){
    if(!wallet(row?.address)||!amount(row.amountWEE))return null
    if(row.address===owner)total+=row.amountWEE
  }
  return amount(total)?total:null
}

export async function readTestStake(owner,signal){
  requireValue(wallet(owner),'ADDRESS')
  const root='/api/testnet/'
  const data=await request(root+'accounts/'+owner+'?limit=25',signal)
  checkHead(data,testChain)
  const {account,stake,reservedWEE,blocks,head,height}=data
  checkAccount(account,owner)
  requireValue(stake===null||(stake?.type==='stake'&&stake.owner===owner&&amount(stake.amount)))
  requireValue(amount(reservedWEE)&&reservedWEE<=(stake?.amount??0))
  requireValue(Array.isArray(blocks)&&blocks.length<=25)
  let previous=height+1
  for(const b of blocks){
    const e=b?.event
    requireValue(b.chainId===testChain&&b.tx?.body?.chainId===testChain&&b.height<previous&&uint(b.height)&&
      hex(b.hash)&&hex(e?.id)&&wallet(e.actor)&&e.actor==='kc'+b.tx.publicKey&&e.kind===b.tx.body.kind&&
      e.height===b.height&&amount(e.paidWEE)&&amount(e.bonusWEE))
    previous=b.height
  }
  const status=await request(root+'status?height='+height,signal)
  checkHead(status,testChain)
  requireValue(status.height===height&&status.head===head,'HEAD_CHANGED')
  const transfer=status.compute?.find(f=>f.id==='transfer')
  const version=transfer?.pendingVersion??transfer?.version
  requireValue(uint(version)&&version>0)
  return {account,stake,blocks,reservedWEE,head,height,version,staking:rewards(data.staking,stake,reservedWEE),
    season:status.seasonSummary,grantAvailable:status.economy?.grantsLeft!==0,...(data.v2===true?{v2:true}:{})}
}

export async function previewStake(owner,state,body,signal){
  const network=body.chainId
  const root=network===chain?'/api/devnet/':'/api/testnet/'
  const {kind,nonce}=body
  requireValue([chain,testChain].includes(network)&&wallet(owner)&&owner===state.account.address&&
    nonce===state.account.nonce&&['fund','bond','unbond','call','allow','pipVote'].includes(kind),'TRANSACTION')
  let order
  if(kind==='pipVote'){
    requireValue(hex(body.ref),'ORDER')
    const data=await request(root+'objects/'+body.ref+'?height='+state.height,signal)
    checkHead(data,network)
    requireValue(data.head===state.head&&data.height===state.height,'HEAD_CHANGED')
    order=data.object
    requireValue(order?.type==='pip'&&order.status==='pending'&&wallet(order.owner)&&wallet(order.recipient)&&
      amount(order.amount)&&order.amount>0&&Array.isArray(order.guardians)&&order.guardians.includes(owner)&&uint(order.expires),'ORDER')
  }
  let result
  try{
    result=await request(root+'preview',signal,JSON.stringify({address:owner,body}))
  }catch(e){e.uncertain=false;throw e}
  checkHead(result,network)
  requireValue(result.head===state.head&&result.height===state.height,'HEAD_CHANGED')
  requireValue(result.address===owner&&result.nonce===nonce&&result.kind===kind&&amount(result.balanceWEE))
  const fee=result.paidWEE, bonus=result.bonusWEE
  if(kind==='call'){
    requireValue(body.operation==='transfer'&&result.operation==='transfer'&&result.amount===body.args[0]&&
      result.version===body.version&&uint(result.cost)&&result.cost>0&&result.cost<=8&&
      uint(bonus)&&bonus<=8-result.cost&&fee===signatureFee+4*result.cost+bonus)
  }else{
    requireValue(fee===(kind==='fund'?0:signatureFee)&&bonus===0)
    if(kind==='fund')requireValue(result.amount===100_000_000)
    else if(kind!=='pipVote')requireValue(result.amount===body.amount)
  }
  return checkProjection(owner,state,body,order,result)
}

function checkProjection(owner,state,body,order,result){
  const {kind}=body,fee=result.paidWEE,bonus=result.bonusWEE
  const paid=(rows,limit)=>{
    if(rows===undefined)return 0
    requireValue(Array.isArray(rows)&&rows.length<=limit)
    let n=0
    for(const row of rows){
      requireValue(wallet(row?.address)&&amount(row.amountWEE))
      if(row.address===owner)n+=row.amountWEE
    }
    requireValue(amount(n))
    return n
  }
  const released=result.releasedWEE??0
  requireValue(amount(released))
  const credits=paid(result.stakingCredits,2048)+paid(result.harvestCredits,1024)+released
  const principal=order?.principal??(kind==='fund'?100_000_000:kind==='call'?-body.args[0]:
    kind==='bond'?-body.amount:kind==='unbond'?body.amount:0)
  const delta=principal-(order?.sponsor?0:fee)+credits
  const realised=result.balanceWEE-state.account.balanceWEE
  requireValue(realised===delta||((kind==='call'||kind==='pip'&&order.author===owner)&&realised===delta+bonus))
  if(kind==='bond'||kind==='unbond')requireValue(result.locked===(state.stake?.amount??0)-principal)
  return {actor:owner,head:state.head,height:state.height,body,fee,bonus,balance:result.balanceWEE,order}
}

export async function readObject(state,ref,type,signal){
  requireValue(noteRef(ref),'ORDER')
  const data=await request('/api/devnet/objects/'+ref+'?height='+state.height,signal)
  checkHead(data)
  requireValue(data.height===state.height&&data.head===state.head,'HEAD_CHANGED')
  const o=data.object
  requireValue(o?.type===type,'OBJECT')
  if(type==='vault'){
    const p=o.policy
    requireValue(!o.closed&&Array.isArray(p?.owners)&&p.owners.length===2&&p.owners.every(walletAddress)&&new Set(p.owners).size===2&&
      p.threshold===2&&p.delay===0&&p.recovery===0&&p.heir===null&&p.inactivity===0&&Array.isArray(p.allowed)&&!p.allowed.length&&
      Array.isArray(p.guardians)&&!p.guardians.length&&Array.isArray(o.sessions)&&!o.sessions.length&&amount(p.limit)&&p.limit>0&&uint(o.epoch),'VAULT_POLICY')
    requireValue(amount(data.balanceWEE))
    return {...o,balanceWEE:data.balanceWEE}
  }else if(type==='proposal'){
    requireValue(hex(o.vault)&&o.change?.type==='payment'&&walletAddress(o.change.to)&&amount(o.change.amount)&&o.change.amount>0&&
      !o.closed&&!o.recovery&&uint(o.epoch)&&Array.isArray(o.votes)&&o.votes.length<=2&&o.votes.every(walletAddress)&&timeOK(o.expires),'VAULT_PAYMENT')
  }else if(type==='module'){
    requireValue(walletAddress(o.owner)&&o.public===true&&uint(o.version),'MODULE')
    o.program=verifySplit(o.program)
  }else if(type==='asset'){
    requireValue(walletAddress(o.owner)&&assetSymbol(o.symbol)&&uint(o.decimals)&&o.decimals<=6&&
      amount(o.cap)&&amount(o.supply)&&o.supply<=o.cap&&typeof o.transferable==='boolean')
  }else if(['swap','join','invoice','stream','campaign','escrow','poll','pip','oracle','cover','sponsor','note'].includes(type)){
    requireValue(validPosition({ref,object:o}),'OBJECT')
  }else if(type==='receipt'){
    requireValue(walletAddress(o.from)&&walletAddress(o.to)&&amount(o.amount)&&o.amount>0&&amount(o.refunded)&&o.refunded<=o.amount)
  }else{
    requireValue(type==='schedule'&&walletAddress(o.owner)&&walletAddress(o.to)&&amount(o.amount)&&o.amount>0&&
      uint(o.count)&&o.count>=1&&o.count<=120&&uint(o.claimed)&&o.claimed<=o.total&&o.total===o.amount*o.count&&o.claimed%o.amount===0&&timeOK(o.start)&&
      uint(o.interval)&&typeof o.closed==='boolean'&&amount(o.count*o.amount))
  }
  return o
}

// Check both the projected cash movement and the specific object fields.
// The mutable state is pinned to the same block as the signed review.
export async function previewAction(state,input,signal){
  const owner=state.account.address
  requireValue(state.v2===true&&input.chainId===chain&&state.account.nonce===input.nonce,'TRANSACTION')
  const {body,fee,unitsWEE}=paymentOrder(owner,input)
  const {kind,ref}=body
  const order={principal:-unitsWEE}
  if(body.sponsorRef){
    const pool=await readObject(state,body.sponsorRef,'sponsor',signal)
    requireValue(!pool.closed&&pool.owner!==owner&&pool.to===owner&&fee<=Math.min(pool.remaining,pool.max)&&pool.until>Date.now(),'SPONSOR')
    order.sponsor=pool.owner
  }
  if(kind==='pip'){
   requireValue(state.sapCost&&state.sapCost.fee===fee,'FEE_LIMIT')
   Object.assign(order,state.sapCost)
  }
  if(['swap','fill','swapCancel'].includes(kind)){
    const offer=order.offer=kind==='swap'?body:await readObject(state,ref,'swap',signal)
    requireValue(!offer.closed,'CLOSED')
    if(kind==='fill')requireValue(owner!==offer.owner&&(!offer.to||owner===offer.to)&&offer.until>Date.now(),'SWAP')
    if(kind==='swapCancel')requireValue(owner===offer.owner,'SWAP')
    if(kind==='swap')requireValue(offer.until>Date.now(),'SCHEDULE_TIME')
    const asset=async id=>{
      if(id==='KIWI')return {symbol:'KIWI',decimals:6}
      const record=await readObject(state,id,'asset',signal)
      requireValue(record.transferable,'NON_TRANSFERABLE')
      if(kind==='swap'){
        const shown=positionAsset(state,id)
        requireValue(shown?.symbol===record.symbol&&shown.decimals===record.decimals,'OBJECT')
      }
      return record
    }
    const [give,want]=await Promise.all([asset(offer.give),asset(offer.want)])
    Object.assign(order,{give,want})
    if(kind==='fill')order.principal=(offer.give==='KIWI'?offer.amount:0)-(offer.want==='KIWI'?offer.price:0)
    if(kind==='swapCancel')order.principal=offer.give==='KIWI'?offer.amount:0
  }else if(kind==='vaultDeposit'){
    const account=await readObject(state,ref,'vault',signal)
    requireValue(account.policy.owners.includes(owner),'VAULT_AUTH')
    Object.assign(order,{account,vault:ref,amount:body.amount})
  }else if(kind==='vaultPropose'||kind==='vaultVote'||kind==='vaultExecute'){
    const q=kind==='vaultPropose'?null:await readObject(state,ref,'proposal',signal)
    const vault=q?.vault??ref
    const account=await readObject(state,vault,'vault',signal)
    const owners=account.policy.owners
    requireValue(owners.includes(owner),'VAULT_AUTH')
    if(q){
      requireValue(q.epoch===account.epoch&&q.votes.every(v=>owners.includes(v))&&new Set(q.votes).size===q.votes.length,'VAULT_PAYMENT')
      requireValue(kind==='vaultVote'?q.votes.length===1&&!q.votes.includes(owner):q.votes.length===2,'VAULT_AUTH')
    }
    const change=q?.change??body.change
    requireValue(change.amount<=account.policy.limit&&change.amount<=account.balanceWEE,'VAULT_LIMIT')
    Object.assign(order,{vault,to:change.to,amount:change.amount,account})
    if(kind==='vaultExecute'&&change.to===owner)order.principal=change.amount
  }else if(kind==='moduleRun'){
    const m=await readObject(state,ref,'module',signal)
    requireValue(body.version===m.version,'STALE_VERSION')
    order.payments=splitEffects(m.program,body.spendLimit)
    order.program=m.program
    order.creator=m.owner
  }else if(kind==='refund'){
    const r=await readObject(state,ref,'receipt',signal)
    requireValue(!r.shared&&owner===r.to&&body.amount<=r.amount-r.refunded,'REFUND')
    order.to=r.from
    order.amount=body.amount
  }else if(['assetMint','assetSeal','assetBurn'].includes(kind)){
    const a=order.asset=await readObject(state,ref,'asset',signal)
    const owned=positionAsset(state,ref)
    requireValue(amount(a.issued)&&a.supply<=a.issued&&a.issued<=a.cap&&typeof a.sealed==='boolean')
    if(kind==='assetBurn')requireValue(owned?.balance>=body.amount&&a.supply>=body.amount,'ASSET_FUNDS')
    else requireValue(owner===a.owner&&!a.sealed&&(kind==='assetSeal'||body.amount<=a.cap-a.issued),'AUTHORITY')
    if(kind!=='assetSeal')requireValue(owned?.symbol===a.symbol&&owned.decimals===a.decimals,'OBJECT')
  }else if(kind==='assetSend'){
    order.asset=await readObject(state,ref,'asset',signal)
    const owned=positionAsset(state,ref)
    requireValue(order.asset.transferable&&owned?.transferable,'NON_TRANSFERABLE')
    requireValue(owned.symbol===order.asset.symbol&&owned.decimals===order.asset.decimals&&owned.balance>=body.amount)
  }else if(kind==='collect'||kind==='cancel'){
    const {object:o}=await fetchPosition(state,ref,signal)
    requireValue(['schedule','stream','sponsor'].includes(o.type)&&!o.closed&&(kind==='collect'?o.type!=='sponsor':o.owner===owner&&(o.revocable||o.type==='sponsor')),'SCHEDULE')
    if(o.type==='sponsor'){order.remaining=o.remaining;order.schedule=o;order.to=owner}
    else{
    order.to=kind==='collect'?o.to:o.owner
    order.remaining=o.total-o.claimed
    order.schedule=o
    }
  }else if(kind==='shareReceipt'){
    const o=await readObject(state,ref,'receipt',signal)
    requireValue(!o.shared&&o.from===owner&&!o.refunded&&o.amount>=2,'SHARED')
    Object.assign(order,{amount:o.amount,to:o.to})
  }else if(kind==='join'){
    const o=await readObject(state,ref,'join',signal)
    requireValue(o.version===body.version,'STALE_VERSION')
    Object.assign(order,splitJoin(o,owner),{record:o})
  }else if(kind==='delegateRewards'){
    requireValue(body.to===null?!!state.staking?.delegation:body.through>state.season?.number&&body.through<=state.season.number+52,'DELEGATION')
  }else if(ref){
    const type={pledge:'campaign',settleCampaign:'campaign',resolve:'escrow',billCancel:'invoice',invoicePay:'invoice',
     oracleUpdate:'oracle',pollVote:'poll',pollClose:'poll',pip:'note',noteCash:'note',pipCancel:'pip',pipIndex:'pip',
     cover:'pip',settleCover:'cover'}[kind]
    requireValue(type,'OBJECT')
    const o=order.record=await readObject(state,ref,type,signal)
    requireValue(!o.closed,'CLOSED')
    if(kind==='invoicePay'){
      requireValue(walletAddress(o.owner)&&o.owner!==owner&&body.amount<=o.remaining[body.office],'QUOTA')
      order.to=o.owner
    }
    if(kind==='resolve'){
      order.to=body.release?o.to:o.owner
      order.amount=o.amount
      if(order.to===owner)order.principal=o.amount
    }
    if(kind==='settleCampaign'){
      order.success=o.raised===o.goal
      order.amount=o.raised
      order.principal=order.success?(owner===o.owner?o.goal:0):o.pledges.reduce((n,p)=>n+(p.actor===owner?p.amount:0),0)
    }
    if(kind==='noteCash')order.principal=order.amount=o.amount
    if(kind==='cover')requireValue(o.recipient===body.to,'COVER_PARTIES')
    if(kind==='settleCover'){
      const pip=await readObject(state,o.pip,'pip',signal)
      requireValue(pip.cover===ref&&pip.recipient===o.to&&pip.status!=='pending','NOT_DUE')
      order.to=pip.status==='cancelled'?o.to:o.owner
      order.amount=o.amount
      if(order.to===owner)order.principal=o.amount
    }
  }
  let r
  try{r=await request('/api/devnet/preview',signal,JSON.stringify({address:owner,body}))}
  catch(e){e.uncertain=false;throw e}
  checkHead(r)
  requireValue(r.head===state.head&&r.height===state.height,'HEAD_CHANGED')
  requireValue(r.address===owner&&r.nonce===body.nonce&&r.kind===kind&&amount(r.balanceWEE))
  requireValue(r.paidWEE===fee&&r.bonusWEE===(order.bonus??0)&&r.sponsor===order.sponsor)
  if(order.offer){
    requireValue(r.amount===order.offer.amount&&(kind!=='swap'||r.to===body.to))
    return checkProjection(owner,state,body,order,r)
  }
  if(kind==='pip')requireValue(r.cost===order.cost)
  if(kind==='join'){
    requireValue(['participants','shares','refunds'].every(k=>Array.isArray(r[k])&&r[k].length===order[k].length&&r[k].every((v,i)=>v===order[k][i]))&&r.amount===order.amount)
    return checkProjection(owner,state,body,order,r)
  }
  if(['resolve','settleCover','settleCampaign','noteCash'].includes(kind)){
    requireValue(r.amount===order.amount&&(!order.to||r.to===order.to))
    return checkProjection(owner,state,body,order,r)
  }
  if(['moduleCreate','vaultVote','vaultPropose','assetSeal','campaign','bill','billCancel','shareReceipt','oracleCreate','oracleUpdate','roots','pollCreate','pollVote','pollClose','delegateRewards','pipCancel','pipIndex'].includes(kind)){
    if(kind==='roots')requireValue(r.objective===body.objective)
    if(kind==='delegateRewards')requireValue(r.to===body.to)
    if(kind==='shareReceipt')requireValue(r.total===order.amount)
    requireValue(r.amount===null)
    return checkProjection(owner,state,body,order,r)
  }
  if(kind==='vaultExecute'){
    requireValue(r.to===order.to&&r.amount===order.amount)
    return checkProjection(owner,state,body,order,r)
  }
  if(kind==='moduleRun')requireValue(Array.isArray(r.payments)&&r.payments.length===2&&
    order.payments.every((p,i)=>p.to===r.payments[i]?.to&&p.amount===r.payments[i]?.amount))
  if(kind==='cancel'&&order.schedule.type==='sponsor'){
    requireValue(r.amount===order.remaining&&r.to===owner)
    order.amount=order.principal=order.remaining
    return checkProjection(owner,state,body,order,r)
  }
  requireValue(amount(r.amount)&&(kind==='cancel'||r.amount>0))
  if(order.to)requireValue(order.to===r.to)
  if(body.to&&kind!=='pip')requireValue(r.to===body.to)
  if(kind==='assetSend'||kind==='assetCreate'){
    const asset=kind==='assetSend'?order.asset:body
    requireValue(r.symbol===asset.symbol&&r.decimals===asset.decimals)
  }
  if(kind==='collect'||kind==='cancel'){
    const due=earned(order.schedule,r.previewTimestamp)-order.schedule.claimed
    requireValue(r.amount<=order.remaining&&r.amount===(kind==='cancel'?order.remaining-due:due))
    if(kind==='cancel'){
      requireValue(amount(r.vestedWEE)&&r.amount+r.vestedWEE===order.remaining)
      order.vestedWEE=r.vestedWEE
    }
    order.amount=r.amount
    order.principal=order.to===owner?r.amount:0
  }else requireValue(r.amount===(kind.startsWith('asset')||kind==='pip'?body.amount:unitsWEE))
  return checkProjection(owner,state,body,order,r)
}

export function positionAsset(state,ref){
 const row=state.portfolio?.items?.find(r=>r.ref===ref&&r.object.type==='asset')
 if(row)return {...row.object,ref,balance:row.balance}
 return state.assets?.find(a=>a.ref===ref)
}
export async function portfolioAt(state,signal,depth=1){
 const {height,head,account:{address}}=state
 requireValue(walletAddress(address)&&uint(depth)&&depth>0)
 const items=[],seen=new Set()
 let nextBefore=null,pages=0,last=height
 do{
   const data=await request('/api/devnet/portfolio?address='+address+'&height='+height+'&limit=50'+(nextBefore?'&before='+nextBefore:''),signal)
   checkHead(data)
   requireValue(data.head===head&&data.height===height&&data.address===address,'HEAD_CHANGED')
   requireValue(Array.isArray(data.items)&&data.items.length<=50)
   for(const row of data.items){
     requireValue(record(row)&&uint(row.height)&&row.height>0&&row.height<=last&&(!nextBefore||row.height<nextBefore)&&!seen.has(row.ref)&&noteRef(row.ref))
     seen.add(row.ref)
     last=row.height
     // Nonstandard contracts remain discoverable in Scan. They must not
     // prevent the owner from using the rest of the wallet.
     if(validPosition(row))items.push(row)
   }
   nextBefore=data.nextBefore
   requireValue(nextBefore===null||(data.items.length&&nextBefore===last))
   pages++
 }while(nextBefore&&pages<depth)
 return {items,nextBefore,depth:pages}
}

export async function fetchPosition(state,ref,signal,activity=false,before){
 requireValue(noteRef(ref)&&walletAddress(state.account.address),'ORDER')
 const data=await request('/api/devnet/objects/'+ref+'?height='+state.height+
   (activity?'&address='+state.account.address+'&activity=1'+(before?'&before='+before:''):''),signal)
 checkHead(data)
 requireValue(data.head===state.head&&data.height===state.height,'HEAD_CHANGED')
 const {object,balanceWEE,balance,ballot}=data
 const row={ref,object,balanceWEE,balance,ballot}
 requireValue(validPosition(row),'OBJECT')
 if(activity){
   const log=data.activity
   let last=before??state.height+1
   requireValue(Array.isArray(log?.items)&&log.items.length<=20)
   for(const e of log.items){
     requireValue(hex(e?.id)&&uint(e.height)&&e.height>0&&e.height<last&&walletAddress(e.actor)&&timeOK(e.timestamp)&&typeof e.kind==='string')
     last=e.height
   }
   requireValue(log.nextBefore===null||(log.items.length&&log.nextBefore===last))
   row.activity=log
   row.height=log.items[0]?.height
 }
 return row
}
