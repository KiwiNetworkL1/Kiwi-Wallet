// Additional, explicitly typed intents. Every signed field is reconstructed
// from primitive values, including the four guardian addresses.
import {refId,walletAddress as addr,timeOK,memoOK} from './primitives.js'
const units=n=>Number.isSafeInteger(n)&&n>=0&&n<=1e12
const positive=n=>units(n)&&n>0
const check=(ok,code='TRANSACTION')=>{if(!ok)throw Error(code)}
const short=(s,n)=>memoOK(s)&&new TextEncoder().encode(s).length<=n
export const noteRef=s=>typeof s==='string'&&/^[a-f0-9]{64}(?::[01])?$/.test(s)
export const schema=Object.freeze({
 swap:['give','amount','want','price','until','to'],fill:['ref'],swapCancel:['ref'],
 vaultDeposit:['ref','amount'],assetMint:['ref','amount','to'],assetBurn:['ref','amount'],assetSeal:['ref'],
 stream:['to','amount','start','end'],escrow:['to','amount','arbiter','until'],resolve:['ref','release'],
 campaign:['goal','until'],pledge:['ref','amount'],settleCampaign:['ref'],
 joinOpen:['to','amount'],join:['ref','version'],shareReceipt:['ref'],
 bill:['cap','quotaA','until','reference'],billCancel:['ref'],invoicePay:['ref','amount','office'],
 oracleCreate:['label','value','until'],oracleUpdate:['ref','value','until'],
 roots:['objective'],delegateRewards:['to','bps','through'],
 pollCreate:['question','until'],pollVote:['ref','choice'],pollClose:['ref'],
 note:['amount','guardians'],pip:['ref','amount','to'],pipIndex:['ref'],pipCancel:['ref'],noteCash:['ref'],
 cover:['ref','amount','to'],settleCover:['ref'],sponsor:['amount','max','to','until']
})
export const objectives={uniform:'Uniforme',host:'Hébergeur',region:'Région',operator:'Opérateur'}
export const choices={yes:'Pour',no:'Contre',abstain:'Abstention'}
export function checkExtra(b,actor){
 const {kind:k,to,amount:n,until}=b
 const keys=schema[k]
 if(keys.includes('to')&&!(['delegateRewards','swap'].includes(k)&&to===null))check(addr(to)&&(actor!==to||k==='assetMint'),'RECIPIENT')
 if(keys.includes('ref'))check(['pip','noteCash'].includes(k)?noteRef(b.ref):refId(b.ref),'ORDER')
 if(keys.includes('until'))check(timeOK(until),'SCHEDULE_TIME')
 if(keys.includes('amount'))check(positive(n),'AMOUNT')
 switch(k){
 case 'swap':{
  const asset=x=>x==='KIWI'||refId(x)
  check(asset(b.give)&&asset(b.want)&&b.give!==b.want&&positive(b.price),'SWAP')
  return b.give==='KIWI'?n:0
 }
 case 'stream':check(timeOK(b.start)&&timeOK(b.end)&&b.end>b.start,'SCHEDULE');break
 case 'join':check(units(b.version)&&b.version<=6,'JOIN_DENIED');break
 case 'joinOpen':check(n>=2,'AMOUNT');break
 case 'bill':check(positive(b.cap)&&b.quotaA===b.cap&&short(b.reference,64),'BILL');break
 case 'invoicePay':check(b.office===0||b.office===1,'QUOTA');break
 case 'campaign':check(positive(b.goal),'AMOUNT');break
 case 'escrow':check(addr(b.arbiter)&&![actor,to].includes(b.arbiter),'ESCROW');break
 case 'resolve':check(typeof b.release==='boolean');break
 case 'oracleCreate':check(short(b.label,48),'ORACLE') // fall through
 case 'oracleUpdate':check(units(b.value),'ORACLE');break
 case 'roots':check(typeof b.objective==='string'&&Object.hasOwn(objectives,b.objective));break
 case 'pollCreate':check(short(b.question,192),'POLL_QUESTION');break
 case 'pollVote':check(typeof b.choice==='string'&&Object.hasOwn(choices,b.choice),'POLL_CHOICE');break
 case 'delegateRewards':check(to===null?b.through===0&&b.bps===0:positive(b.bps)&&b.bps<=10000&&positive(b.through),'DELEGATION');break
 case 'cover':check(n<=1000000,'COVER_LIMIT');break
 case 'sponsor':check(positive(b.max)&&b.max<=n,'SPONSOR');break
 case 'note':{
  const a=b.guardians
  check(Array.isArray(a)&&a.length===4&&Reflect.ownKeys(a).length===5,'GUARDIANS')
  b.guardians=Array.from({length:4},(_,i)=>Object.getOwnPropertyDescriptor(a,i)?.value)
  check(b.guardians.every(addr)&&!b.guardians.includes(actor)&&new Set(b.guardians).size===4,'GUARDIANS')
  break
 }
 }
 return ['vaultDeposit','stream','escrow','pledge','joinOpen','invoicePay','note','cover','sponsor'].includes(k)?n:0
}

export function additionalReceipt(e,b,o){
 const k=b.kind
 const created=['swap','stream','campaign','escrow','bill','joinOpen','shareReceipt','oracleCreate','pollCreate','note','pip','cover','sponsor']
 if(created.includes(k)?e.ref!==e.id:b.ref&&e.ref!==b.ref)return false
 if(b.amount!==undefined&&e.amount!==b.amount)return false
 if(b.to!==undefined&&k!=='pip'&&e.to!==b.to)return false
 switch(k){
 case 'swap':case 'fill':case 'swapCancel':{
   const offer=k==='swap'?b:o?.offer
   return !!offer&&['give','want','amount','price'].every(key=>e[key]===offer[key])
 }
 case 'assetMint':case 'assetBurn':return e.supply===o?.asset?.supply+(k==='assetMint'?b.amount:-b.amount)
 case 'assetSeal':return e.sealed===true
 case 'stream':return e.start===b.start&&e.revocable===true
 case 'resolve':case 'settleCover':return !!o&&e.to===o.to&&e.amount===o.amount
 case 'campaign':return e.goal===b.goal&&e.until===b.until
 case 'pledge':return e.raised===o?.record?.raised+b.amount
 case 'settleCampaign':return !!o&&e.success===o.success&&e.amount===o.amount
 case 'bill':return e.cap===b.cap&&e.reference===b.reference&&e.until===b.until
 case 'billCancel':return e.closed===true
 case 'invoicePay':return !!o&&e.to===o.to&&e.office===b.office
 case 'shareReceipt':return !!o&&e.receipt===b.ref&&e.total===o.amount
 case 'join':return !!o&&e.version===b.version+1&&e.amount===o.amount&&same(e.refunds,o.refunds)&&same(e.shares,o.shares)&&same(e.participants,o.participants)
 case 'oracleCreate':case 'oracleUpdate':return e.value===b.value&&e.until===b.until&&e.version===(k==='oracleCreate'?1:o?.record?.version+1)
 case 'pollCreate':return e.question===b.question&&e.until===b.until
 case 'pollVote':return e.choice===b.choice&&positive(e.weightWEE)
 case 'pollClose':return ['noQuorum','rejected','approved','tie'].includes(e.result)
 case 'roots':return e.objective===b.objective
 case 'delegateRewards':return e.bps===b.bps&&e.through===b.through&&e.revoked===(b.to===null)
 case 'note':return same(e.guardians,b.guardians)
 case 'pip':return e.input===b.ref&&e.recipient===b.to&&e.status==='pending'
 case 'noteCash':return !!o&&e.amount===o.amount&&e.recipient===e.actor
 case 'pipCancel':return e.status==='cancelled'
 case 'pipIndex':return e.status==='indexed'
 case 'cover':return e.pip===b.ref
 case 'vaultDeposit':case 'joinOpen':case 'sponsor':case 'escrow':return true
 default:return false
 }
}
const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((v,i)=>v===b[i])

export function splitJoin(record,owner){
 const {participants:p,shares:old,total,to,version}=record
 check(Array.isArray(p)&&Array.isArray(old)&&old.length===p.length&&p.length>0&&p.length<8&&
   p.every(addr)&&new Set(p).size===p.length&&!p.includes(owner)&&addr(to)&&owner!==to&&version===p.length-1&&
   positive(total)&&total>p.length&&old.every((x,i)=>x===Math.floor(total/p.length)+Number(i<total%p.length)),'JOIN_DENIED')
 const participants=[...p,owner],n=participants.length
 const shares=participants.map((_,i)=>Math.floor(total/n)+Number(i<total%n))
 return {participants,shares,refunds:old.map((v,i)=>v-shares[i]),amount:shares.at(-1),principal:-shares.at(-1)}
}

export function earned(o,now){
 if(o.type==='stream')return Number(BigInt(o.amount)*BigInt(Math.max(0,Math.min(o.end,now)-o.start))/BigInt(o.end-o.start))
 return (now<o.start?0:o.interval===0?1:Math.min(o.count,1+Math.floor((now-o.start)/o.interval)))*o.amount
}
