import {refId,walletAddress as addr,assetSymbol,memoOK,timeOK,verifySplit} from './actions.js'
import {noteRef} from './extra.js'
export const objectNames={vault:'Compte partagé',proposal:'Proposition',module:'Module',asset:'Actif',schedule:'Paiement programmé',stream:'Flux continu',invoice:'Facture',join:'Dépense partagée',poll:'Consultation',campaign:'Collecte',escrow:'Séquestre',oracle:'Source de données',pip:'Ordre Sap',sponsor:'Réserve de frais',cover:'Couverture',swap:'Échange',note:'Billet Kiwi'}
export const whole=n=>Number.isSafeInteger(n)&&n>=0
const cash=n=>whole(n)&&n<=1e12
const positive=n=>cash(n)&&n>0
const list=(v,max=8)=>Array.isArray(v)&&v.length<=max&&v.every(addr)&&new Set(v).size===v.length
export function isPair(o){
 const p=o?.policy
 return !!(o?.type==='vault'&&p?.owners?.length===2&&p.threshold===2&&p.delay===0&&p.recovery===0&&p.heir===null&&p.inactivity===0&&
 Array.isArray(p.allowed)&&!p.allowed.length&&Array.isArray(p.guardians)&&!p.guardians.length&&Array.isArray(o.sessions)&&!o.sessions.length)
}
export function split(o){
 try{return o.public&&verifySplit(o.program)}catch{return null}
}
// A read-only position must validate before it reaches any renderer.
// The signer separately re-reads the source at the reviewed height.
export function validPosition({ref,object:o,balanceWEE,balance}){
 if(!o||typeof o.type!=='string'||!Object.hasOwn(objectNames,o.type)||!(o.type==='note'?noteRef(ref):refId(ref)))return false
 if(!['vault','proposal','join'].includes(o.type)&&!addr(o.owner))return false
 if(o.to!=null&&!addr(o.to)&&o.to!=='kc:treasury')return false
 if(o.closed!==undefined&&typeof o.closed!=='boolean')return false
 switch(o.type){
 case 'vault':return list(o.policy?.owners)&&positive(o.policy.threshold)&&o.policy.threshold<=o.policy.owners.length&&positive(o.policy.limit)&&cash(balanceWEE)&&whole(o.epoch)&&cash(o.spent)&&whole(o.day)
 case 'proposal':return refId(o.vault)&&whole(o.epoch)&&list(o.votes)&&o.votes.length&&timeOK(o.expires)&&(o.ready===null||timeOK(o.ready))&&
   (o.change?.type==='payment'?addr(o.change.to)&&positive(o.change.amount):['session','policy'].includes(o.change?.type))
 case 'module':return memoOK(o.name)&&whole(o.version)&&Array.isArray(o.program)&&o.program.length<=32&&typeof o.public==='boolean'
 case 'asset':return assetSymbol(o.symbol)&&whole(o.decimals)&&o.decimals<=6&&positive(o.cap)&&cash(o.supply)&&cash(o.issued)&&o.supply<=o.issued&&o.issued<=o.cap&&cash(balance)&&balance<=o.supply&&typeof o.transferable==='boolean'&&typeof o.sealed==='boolean'
 case 'stream':case 'schedule':return addr(o.to)&&positive(o.amount)&&positive(o.total)&&cash(o.claimed)&&o.claimed<=o.total&&timeOK(o.start)&&typeof o.revocable==='boolean'&&
   (o.returned===undefined||cash(o.returned)&&o.returned+o.claimed===o.total)&&
   (o.type==='stream'?o.total===o.amount&&timeOK(o.end)&&o.end>o.start:positive(o.count)&&o.count<=120&&whole(o.interval)&&(o.count===1||o.interval>=60000)&&o.total===o.amount*o.count&&o.claimed%o.amount===0)
 case 'invoice':return positive(o.cap)&&Array.isArray(o.remaining)&&o.remaining.length===2&&o.remaining.every(cash)&&o.remaining[0]+o.remaining[1]<=o.cap&&(!o.until||timeOK(o.until))&&(!o.reference||memoOK(o.reference))
 case 'join':return (addr(o.to)||o.to==='kc:treasury')&&positive(o.total)&&list(o.participants)&&o.participants.length>0&&o.version===o.participants.length-1&&Array.isArray(o.shares)&&o.shares.length===o.participants.length&&o.shares.every(positive)&&o.shares.reduce((n,x)=>n+x,0)===o.total
 case 'campaign':return positive(o.goal)&&cash(o.raised)&&o.raised<=o.goal&&timeOK(o.until)&&Array.isArray(o.pledges)&&o.pledges.length<=32&&o.pledges.every(p=>addr(p?.actor)&&positive(p.amount))&&o.pledges.reduce((n,p)=>n+p.amount,0)===o.raised
 case 'escrow':return addr(o.to)&&positive(o.amount)&&addr(o.arbiter)&&timeOK(o.until)
 case 'oracle':return memoOK(o.label)&&cash(o.value)&&whole(o.version)&&timeOK(o.until)
 case 'poll':return typeof o.question==='string'&&o.question.length<=192&&timeOK(o.until)&&[o.yesWEE,o.noWEE,o.abstainWEE,o.turnoutWEE,o.voters,o.snapshot,o.quorumWEE,o.eligibleWEE].every(whole)
 case 'pip':return positive(o.amount)&&addr(o.recipient)&&list(o.guardians,4)&&o.guardians.length===4&&Array.isArray(o.votes)&&o.votes.length<=3&&o.votes.every(v=>addr(v?.guardian))&&whole(o.expires)&&['pending','open','indexed','cancelled'].includes(o.status)
 case 'cover':return positive(o.amount)&&refId(o.pip)&&addr(o.to)&&whole(o.expires)
 case 'note':return positive(o.amount)&&list(o.guardians,4)&&o.guardians.length===4&&(!o.pending||refId(o.pending))&&(!o.spent||refId(o.spent))
 case 'swap':return o.give!==o.want&&(!o.to||addr(o.to))&&(!o.taker||addr(o.taker))&&typeof o.closed==='boolean'&&positive(o.amount)&&positive(o.price)&&timeOK(o.until)&&[o.give,o.want].every(a=>a==='KIWI'||refId(a))
 case 'sponsor':return addr(o.to)&&cash(o.remaining)&&positive(o.max)&&timeOK(o.until)
 }
}
export function objectRef(e){
 if(!e||!noteRef(e.ref))return ''
 return /^(vault|module|asset|oracle|poll|pip)/.test(e.kind)||['note','noteCash','schedule','stream','collect','cancel','campaign','settleCampaign','pledge','escrow','resolve','join','joinOpen','shareReceipt','bill','billCancel','invoice','invoicePay','sponsor','cover','settleCover','swap','fill','swapCancel'].includes(e.kind)?e.ref:''
}
