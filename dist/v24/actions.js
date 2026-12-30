import {schema,checkExtra,additionalReceipt} from './extra.js'
// Wire shapes understood by the Wallet. The signer never accepts generic
// JSON, arbitrary opcodes, getters, implicit unit conversions or other sites.
export const actions=Object.freeze([...Object.keys(schema),'bundle','refund','schedule','collect','cancel','assetCreate','assetSend','vaultCreate','vaultPropose','vaultVote','vaultExecute','moduleCreate','moduleRun'])
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const field=(o,k)=>Object.getOwnPropertyDescriptor(o,k)?.value
const exact=(o,keys)=>o!=null&&Object.getPrototypeOf(o)===Object.prototype&&
  Reflect.ownKeys(o).length===keys.length&&keys.every(k=>has(Object.getOwnPropertyDescriptor(o,k)??{},'value'))
const uint=(n,cap=1e12)=>Number.isSafeInteger(n)&&n>=0&&n<=cap
const units=n=>uint(n)&&n>0
import {refId,assetSymbol,walletAddress,memoOK,timeOK} from './primitives.js'
export {refId,assetSymbol,walletAddress,memoOK,timeOK}
function require(ok,code='TRANSACTION'){if(!ok)throw Object.assign(Error(code),{code})}
export function transferExtras(o){
 const extras={}
 for(const key of ['memo','maxFeeWEE','validUntil']){
  if(!has(o,key))continue
  const value=field(o,key)
  require(key==='memo'?memoOK(value):key==='maxFeeWEE'?uint(value):timeOK(value))
  extras[key]=value
 }
 return extras
}
export function transferTerms(memo,fee,validUntil=Date.now()+900000){
 require(!memo||memoOK(memo),'MEMO')
 require(timeOK(validUntil)&&validUntil>Date.now(),'REQUEST_EXPIRED')
 require(uint(fee))
 return {...memo?{memo}:{},maxFeeWEE:fee,validUntil}
}
export function unitInput(text,decimals){
 require(typeof text==='string'&&text.length<=40&&uint(decimals,6),'ASSET_AMOUNT')
 const s=text.trim().replace(',','.')
 require(/^\d+(?:\.\d+)?$/.test(s),'ASSET_AMOUNT')
 const [whole,fraction='']=s.split('.')
 const n=Number(whole+fraction.padEnd(decimals,'0'))
 require(fraction.length<=decimals&&units(n),'ASSET_AMOUNT')
 return n
}
export function unitText(n,decimals){
 require(uint(n)&&uint(decimals,6))
 const digits=String(n).padStart(decimals+1,'0')
 return !decimals?digits:(digits.slice(0,-decimals)+','+digits.slice(-decimals)).replace(/0+$/,'').replace(/,$/,'')
}
function readPay(row,actor){
 require(exact(row,['kind','to','amount'])&&row.kind==='pay')
 require(walletAddress(row.to)&&row.to!==actor,'RECIPIENT')
 require(units(row.amount),'AMOUNT')
 return {kind:'pay',to:row.to,amount:row.amount}
}
export function pairPolicy(first,second,limit){
 require(walletAddress(first)&&walletAddress(second)&&first!==second&&units(limit),'VAULT_POLICY')
 return {owners:[first,second],threshold:2,limit,delay:0,allowed:[],guardians:[],recovery:0,heir:null,inactivity:0}
}
export function splitProgram(first,second){
 require(walletAddress(first)&&walletAddress(second)&&first!==second,'RECIPIENT')
 // Writes to every register before use. On odd amounts the second party
 // receives the remaining WEE. Neither target can change between runs.
 return [['arg',0,0],['const',1,2],['copy',2,0],['div',0,1],['sub',2,0],['pay',0,first],['pay',2,second]]
}
function list(input,n){
 require(Array.isArray(input)&&input.length===n&&Reflect.ownKeys(input).length===n+1)
 return Array.from({length:n},(_,i)=>field(input,i))
}
export function verifySplit(rows){
 const clone=list(rows,7).map(row=>list(row,3))
 const expected=splitProgram(clone[5][2],clone[6][2])
 require(clone.every((row,i)=>row.every((v,j)=>v===expected[i][j])),'MODULE')
 return expected
}
export function splitEffects(program,amount){
 return [{to:program[5][2],amount:Math.floor(amount/2)},{to:program[6][2],amount:Math.ceil(amount/2)}]
}
export function paymentOrder(actor,o){
 const kind=field(o,'kind'),nonce=field(o,'nonce'),chainId=field(o,'chainId')
 require(walletAddress(actor)&&actions.includes(kind)&&uint(nonce,Number.MAX_SAFE_INTEGER)&&
   ['kiwi-devnet-1','kiwi-testnet-1'].includes(chainId))
 const fields={...schema,
  vaultCreate:['amount','policy'],vaultPropose:['ref','change'],vaultVote:['ref'],vaultExecute:['ref'],
  moduleCreate:['name','public','program'],moduleRun:['ref','args','version','spendLimit'],
  bundle:['actions'],refund:['ref','amount'],schedule:['to','amount','start','count','interval'],
  collect:['ref'],cancel:['ref'],assetCreate:['symbol','decimals','cap','amount','transferable'],assetSend:['ref','to','amount']
 }[kind]
 const extras=transferExtras(o)
 if(has(o,'sponsorRef')){
  const id=field(o,'sponsorRef')
  require(chainId==='kiwi-devnet-1'&&refId(id)&&['bundle','refund','assetSend','moduleRun','collect'].includes(kind),'SPONSOR')
  extras.sponsorRef=id
 }
 require(exact(o,['chainId','kind','nonce',...fields,...Object.keys(extras)]))
 const b={kind,chainId,nonce,...extras}
 for(const key of fields)b[key]=o[key]
 if(Object.hasOwn(schema,kind)){
  const fee=kind==='pip'?b.maxFeeWEE:kind==='pipCancel'?0:65
  require(chainId==='kiwi-devnet-1'&&b.maxFeeWEE===fee&&uint(fee,169)&&(kind!=='pip'||fee>65)&&timeOK(b.validUntil),'FEE_LIMIT')
  return {body:b,fee,unitsWEE:checkExtra(b,actor)}
 }
 if(has(b,'ref'))require(refId(b.ref),'ORDER')
 if(has(b,'to'))require(walletAddress(b.to)&&b.to!==actor,'RECIPIENT')
 if(has(b,'amount'))require(units(b.amount),'AMOUNT')
 let fee=65,unitsWEE=0
 if(kind==='vaultCreate'){
  const p=b.policy
  require(exact(p,['owners','threshold','limit','delay','allowed','guardians','recovery','heir','inactivity']))
  const [a,c]=list(p.owners,2)
  require(a===actor&&p.threshold===2&&p.delay===0&&p.recovery===0&&p.heir===null&&p.inactivity===0,'VAULT_POLICY')
  list(p.allowed,0);list(p.guardians,0)
  b.policy=pairPolicy(a,c,p.limit)
  unitsWEE=b.amount
 }else if(kind==='vaultPropose'){
  const c=b.change
  require(exact(c,['type','to','amount'])&&c.type==='payment'&&walletAddress(c.to)&&units(c.amount),'PAYMENT')
  b.change={type:'payment',to:c.to,amount:c.amount}
 }else if(kind==='moduleCreate'){
  require(b.public===true&&b.name==='Split 50/50','MODULE')
  b.program=verifySplit(b.program)
 }else if(kind==='moduleRun'){
  b.args=list(b.args,1)
  require(units(b.spendLimit)&&b.spendLimit>=2&&b.spendLimit===b.args[0]&&uint(b.version,Number.MAX_SAFE_INTEGER),'MODULE')
  unitsWEE=b.spendLimit
 }else if(kind==='bundle'){
  const rows=b.actions
  require(Array.isArray(rows)&&rows.length>=1&&rows.length<=32&&Reflect.ownKeys(rows).length===rows.length+1,'BUNDLE')
  b.actions=Array.from({length:rows.length},(_,i)=>readPay(field(rows,i),actor))
  require(new Set(b.actions.map(r=>r.to)).size===rows.length,'DUPLICATE_RECIPIENT')
  unitsWEE=b.actions.reduce((sum,r)=>sum+r.amount,0)
  fee*=rows.length
 }else if(kind==='assetCreate'){
  require(assetSymbol(b.symbol),'SYMBOL')
  require(uint(b.decimals,6)&&units(b.cap)&&b.cap>=b.amount&&typeof b.transferable==='boolean','ASSET_AMOUNT')
 }else if(kind==='schedule'){
  require(timeOK(b.start)&&uint(b.count,120)&&b.count>=1&&uint(b.interval,Number.MAX_SAFE_INTEGER)&&
    (b.count===1?b.interval===0:b.interval>=60000)&&timeOK(b.start+b.interval*(b.count-1)),'SCHEDULE')
  unitsWEE=b.amount*b.count
 }else if(kind==='refund')unitsWEE=b.amount
 require(uint(unitsWEE),'AMOUNT')
 require(b.maxFeeWEE===fee&&timeOK(b.validUntil),'FEE_LIMIT')
 return {body:b,fee,unitsWEE}
}
export function matchesReceipt(e,b,expected){
 if(e.kind!==b.kind||e.paidWEE!==b.maxFeeWEE||e.bonusWEE!==(b.kind==='pip'?expected?.bonus:0))return false
 if(e.sponsor!==expected?.sponsor||!!b.sponsorRef!==!!e.sponsor)return false
 if(Object.hasOwn(schema,b.kind))return additionalReceipt(e,b,expected)
 if(b.kind==='vaultCreate')return e.ref===e.id&&e.amount===b.amount
 if(b.kind==='vaultPropose')return e.ref===e.id&&e.vault===b.ref
 if(b.kind==='vaultVote')return e.ref===b.ref&&e.vault===expected?.vault
 if(b.kind==='vaultExecute')return e.ref===b.ref&&e.vault===expected?.vault&&e.amount===expected?.amount&&e.to===expected?.to
 if(b.kind==='moduleCreate')return e.ref===e.id&&e.version===0&&e.name===b.name
 if(b.kind==='moduleRun')return e.ref===b.ref&&e.version===b.version+1&&e.amount===b.spendLimit&&
  Array.isArray(e.payments)&&e.payments.length===2&&expected?.payments?.every((p,i)=>p.to===e.payments[i]?.to&&p.amount===e.payments[i]?.amount)
 if((b.ref||['assetCreate','schedule'].includes(b.kind))&&e.ref!==(b.ref??e.id))return false
 if(['assetSend','assetCreate'].includes(b.kind)&&e.amount!==b.amount)return false
 if(b.kind==='assetCreate'&&(e.symbol!==b.symbol||e.decimals!==b.decimals||e.transferable!==b.transferable||e.cap!==b.cap))return false
 if(b.kind==='assetSend'&&(e.to!==b.to||e.from!==e.actor||!expected?.asset||e.symbol!==expected.asset.symbol||e.decimals!==expected.asset.decimals))return false
 if(b.kind==='schedule'&&(e.amount!==b.count*b.amount||e.to!==b.to))return false
 if(b.kind==='bundle'){
  if(e.amount!==b.actions.reduce((sum,r)=>sum+r.amount,0)||!Array.isArray(e.results)||e.results.length!==b.actions.length)return false
  return b.actions.every((row,i)=>e.results[i]?.kind==='pay'&&e.results[i].to===row.to&&e.results[i].amount===row.amount)
 }
 if(['collect','cancel','refund'].includes(b.kind)){
  if(!expected||e.to!==expected.to||!uint(e.amount))return false
  if(b.kind==='cancel'&&expected.schedule?.type==='sponsor')return e.amount===expected.remaining
  if(b.kind==='cancel')return uint(e.vestedWEE)&&e.beneficiary===expected.schedule.to&&e.amount<=expected.amount&&
    e.amount+e.vestedWEE===expected.remaining&&(expected.schedule.type==='stream'||e.amount%expected.schedule.amount===0)
  if(!e.amount)return false
  return b.kind==='collect'?e.amount>=expected.amount&&e.amount<=expected.remaining:e.amount===expected.amount
 }
 return true
}
