import {unitText,assetSymbol,memoOK,refId,walletAddress} from './actions.js'
import {movement,harvestCredits,stakingPayment,accountFee} from './rpc.js'

// All labels are local. A receipt can contain arbitrary values from the RPC.
const names = {
  transfer:'Transfert', flow:'Flow', cascade:'Cascade', reflex:'Reflex', sap:'Sap'
}
const native = {
  settleCampaign:['Collecte clôturée','Collecte'],pollCreate:['Consultation créée','Vote pondéré'],pollVote:['Vote enregistré','Consultation'],pollClose:['Consultation close','Vote pondéré'],
  delegateRewards:['Délégation des gains','Staking'],cover:['Couverture ouverte','Kiwi Sap'],settleCover:['Couverture réglée','Kiwi Sap'],
  swap:['Offre créée','Échange'],fill:['Offre acceptée','Échange'],swapCancel:['Offre retirée','Échange'],
  batch:['Paiements relayés','Kiwi'],pay:['Paiement','Kiwi'], bundle:['Envoi groupé','Kiwi Bundle'], refund:['Remboursement','Paiement reçu'],
  bill:['Facture','Invoice'],billCancel:['Facture annulée','Invoice'],payBills:['Factures réglées','Tide'],
  shareReceipt:['Partage de reçu','Join'],sponsor:['Frais sponsorisés','Réserve de frais'],tick:['Horloge','Kiwi Clock'],
  assetCreate:['Actif créé','Kiwi Assets'],assetSend:['Transfert d’actif','Kiwi Assets'],assetMint:['Émission','Kiwi Assets'],
  assetBurn:['Destruction','Kiwi Assets'],assetSeal:['Émission clôturée','Kiwi Assets'],assetApprove:['Autorisation','Kiwi Assets'],
  assetSpend:['Transfert autorisé','Kiwi Assets'],schedule:['Paiement programmé','Kiwi Clock'],stream:['Versement continu','Kiwi Clock'],
  collect:['Encaissement','Kiwi Clock'],cancel:['Annulation','Restitution'],
  vaultCreate:['Trésorerie créée','Kiwi Accounts'],vaultDeposit:['Dépôt','Kiwi Accounts'],vaultVote:['Approbation','Kiwi Accounts'],
  vaultPropose:['Proposition','Kiwi Accounts'],vaultExecute:['Exécution','Kiwi Accounts'],vaultSpend:['Paiement autorisé','Kiwi Accounts'],
  vaultRecover:['Récupération','Kiwi Accounts'],vaultVeto:['Veto','Kiwi Accounts'],vaultInherit:['Succession','Kiwi Accounts'],
  vaultHeartbeat:['Confirmation','Kiwi Accounts'],moduleCreate:['Module créé','Kiwi Modules'],moduleRun:['Exécution','Kiwi Modules'],
  oracleCreate:['Source créée','Kiwi Modules'],oracleUpdate:['Source actualisée','Kiwi Modules'],
  escrow:['Dépôt','Séquestre'],resolve:['Règlement','Séquestre'],campaign:['Création','Collecte'],pledge:['Participation','Collecte'],
  seasonTask:['Prime de saison','Mise en réserve'],
  seasonPool:['Budget de jeux','Mise en réserve'],
  seasonPlay:['Participation','Demande de jeu'],
  seasonConfirm:['Participation confirmée','Jeu'],
  seasonPay:['Récompense de jeu','Budget de saison'],
  seasonClaim:['Retrait de saison','Crédit débloqué'],
  seedClaim:['Achat de Seed','Kiwi Seeds'],
  seedPrimary:['Seed principale','Kiwi Seeds'],
  seedTransfer:['Transfert de Seed','Kiwi Seeds'],
  bond:['Dépôt de caution','Fonds bloqués'],
  unbond:['Retrait de caution','Fonds libérés'],
  sap:['Kiwi Sap','Calcul de capacité'],
  invoice:['Création de facture','Invoice'],
  invoicePay:['Paiement de facture','Invoice'],
  joinOpen:['Dépense partagée','Join'],
  join:['Participation','Join'],
  shield:['Dépôt en réserve','Shield'],
  shieldPay:['Ordre de paiement','Shield'],
  shieldApprove:['Approbation','Shield'],
  shieldClose:['Clôture de réserve','Shield'],
  rebound:['Double réserve','Rebound'],
  tide:['Paiement groupé','Tide'],
  note:['Création de billet','Fonds bloqués'],
  noteCash:['Encaissement','Billet Kiwi'],
  pip:['Ordre de paiement','PIP'],
  pipVote:['Vote de gardien','PIP'],
  pipCancel:['Annulation','PIP'],
  pipIndex:['Indexation','PIP'],
  roots:['Vote','Kiwi Roots'],
  allow:['Autorisation','Kiwi Sap']
}
const lookup = (table,key) => typeof key === 'string' && Object.hasOwn(table,key) ? table[key] : null
const uint = n => Number.isSafeInteger(n) && n >= 0

export const eventTitle=kind=>lookup(native,kind)?.[0]||'Opération'
function metadata(e) {
  const rows = []
  if (['proposal','call','sap','pip'].includes(e.kind) && uint(e.version) && e.version > 0) {
    rows.push(['Programme Compute','#'+e.version])
    if (uint(e.cost)) {
      const prior = e.kind === 'proposal' && uint(e.priorCost) ? e.priorCost+' → ' : ''
      rows.push(['Coût de calcul',prior+e.cost+' unités'])
    }
  }
  const status = lookup({pending:'En attente',open:'Certifié',cancelled:'Annulé',indexed:'Indexé'},e.status)
  if (status) rows.push(['État de l’ordre',status])
  if (['shieldApprove','shieldPay'].includes(e.kind) && typeof e.settled === 'boolean') {
    rows.push(['Paiement',e.settled?'Réglé':'En attente'])
  }
  if (uint(e.approved) && e.approved <= 3) rows.push(['Approbations',e.approved+' / 3'])
  const vote = lookup({uniform:'Uniforme',host:'Hébergeur',region:'Région',operator:'Opérateur'},e.objective)
  if (e.kind === 'roots' && vote) rows.push(['Objectif',vote])
  return rows
}

// Amounts are for this account, in whole WEE. A null value means unavailable
// or not applicable. A zero fee means this account actually paid no fee.
export function transactionInfo(block,address,booked) {
  const computed = movement(block,address)
  // Prefer confirmed balance changes when consecutive local records exist.
  // Never explain a booked amount with a contradictory event breakdown.
  const verified=Number.isSafeInteger(booked)
  const net=verified?booked:computed
  const direction = net > 0 ? 'in' : net < 0 ? 'out' : 'neutral'
  if (['settleCampaign','swap','fill','swapCancel'].includes(block?.event?.kind)&&refId(block.event.id)) {
    const [title,subtitle]=native[block.event.kind]
    const e=block.event
    return {title,subtitle,direction,net,amount:null,fee:accountFee(e,address),reward:null,from:null,to:null,fields:refId(e.ref)&&e.ref!==e.id?[['Référence',e.ref]]:[]}
  }
  if (net === null || (verified && net!==computed)) return {
    title:'Transaction',subtitle:'Détails indisponibles',direction,net,
    amount:null,fee:null,reward:null,from:null,to:null,fields:[]
  }
  const e = block.event
  const signer = address === e.actor
  const fee = accountFee(e,address)
  const deferred = e.author === address && e.rewardDeferred ? e.bonusWEE : 0
  const released = signer ? (e.releasedWEE??0) : 0
  const reward = e.author === address && !deferred ? e.bonusWEE : 0
  // Remove charges and authorship credits from the change in spendable
  // balance. This also handles repeated recipients and self-allocations.
  const harvest=harvestCredits(e,address)
  const stakePaid=stakingPayment(e,address)
  const principal = net + fee - reward - released - stakePaid - (harvest?harvest.prize+harvest.refund:0)
  const amount = Math.abs(principal) || null
  const fields = metadata(e)
  const body=block.tx?.body
  if(memoOK(e.memo)&&e.memo===body?.memo)fields.push(['Mémo public',e.memo])
  if(refId(e.ref)&&e.ref!==e.id)fields.push(['Référence',e.ref])
  if(e.kind==='delegateRewards'&&uint(e.bps))fields.push(['Part des gains',e.revoked?'Révoquée':(e.bps/100).toLocaleString('fr-FR')+' %'])
  if(e.kind==='pollVote'&&['yes','no','abstain'].includes(e.choice))fields.push(['Vote',{yes:'Pour',no:'Contre',abstain:'Abstention'}[e.choice]])
  if(e.kind==='bundle')fields.push(['Destinataires',String(e.results.length)])
  if(e.kind==='schedule'&&uint(body?.count))fields.push(['Échéances',String(body.count)])
  if(e.kind==='cancel'&&uint(e.vestedWEE)&&e.vestedWEE)fields.push(['Montant acquis',e.vestedWEE+' WEE'])
  let token
  if(e.kind.startsWith('asset')&&assetSymbol(e.symbol)&&uint(e.decimals)&&e.decimals<=6&&uint(e.amount)&&e.amount<=1e12){
    const amountText=unitText(e.amount,e.decimals)+' '+e.symbol
    const sign=e.kind==='assetMint'&&e.to===address?1:e.kind==='assetBurn'&&signer?-1:['assetSend','assetSpend'].includes(e.kind)?e.to===address?1:e.from===address?-1:0:
      e.kind==='assetCreate'&&signer?1:0
    if(sign)token={amountText,sign}
    fields.push(['Unités',amountText])
  }else if(e.kind.startsWith('asset')&&uint(e.amount))fields.push(['Unités indivisibles',String(e.amount)])
  if(e.sponsor)fields.push([e.sponsor===address?'Prélevé sur la réserve':'Frais pris en charge',String(e.paidWEE)+' WEE'],['Parrain',e.sponsor])
  const rows=e.kind==='batch'?e.results.filter(r=>r.from===address||r.to===address):null
  if(rows)fields.push(['Paiements du bloc',String(e.results.length)])
  const program = lookup(names,e.operation) || 'Kiwi Compute'
  let [title,subtitle] = lookup(native,e.kind) || ['Transaction','Kiwi']
  let from = null, to = null
  const onlyHarvest= !rows?.length&&!token&&!signer&&!principal&&!reward&&harvest&&(harvest.prize||harvest.refund||harvest.deferred)
  const onlyStake=!rows?.length&&!token&&!signer&&!principal&&!reward&&!onlyHarvest&&stakePaid>0
  if(onlyStake){
    title='Versement de staking'
    subtitle='Staking et Sap'
    to=address
  }else if(deferred&&!principal&&!onlyHarvest){
    title='Prime différée'
    subtitle=program
    from=e.actor
    to=address
  }else if(onlyHarvest){
    title=harvest.prize&&harvest.refund?'Récolte':harvest.prize?'Prime de saison':harvest.refund?'Remboursement':'Crédit différé'
    subtitle='Récolte de saison'
    to=address
  }else if (!signer && reward && !principal) {
    title = 'Prime Compute'
    subtitle = program
    from = e.actor
    to = address
  } else if (['seedClaim','seedPrimary','seedTransfer'].includes(e.kind)) {
    subtitle = e.name+'.kiwi'
    if (e.kind === 'seedTransfer') {
      from = e.actor
      to = e.recipient
      if (!signer) title = 'Seed reçue'
    }
    fields.push(['Seed',subtitle])
  } else if (rows) {
    if(rows.length===1){from=rows[0].from;to=rows[0].to}
    if(signer)title='Relais de paiements'
  } else if (['pay','refund','schedule','stream','assetSend','assetSpend'].includes(e.kind)) {
    from=['assetSend','assetSpend'].includes(e.kind)?e.from:e.actor
    to=e.to
    if(token)title=token.sign===1?'Actif reçu':'Actif envoyé'
  } else if (['collect','cancel','vaultExecute','vaultSpend'].includes(e.kind)) {
    to=e.kind==='cancel'&&e.beneficiary===address?address:walletAddress(e.to)?e.to:null
  } else if (e.kind === 'seasonPay') {
    from=e.actor
    to=e.recipient
    if(signer)title='Récompense versée'
  } else if (e.kind === 'seasonTask') {
    from=e.actor
    subtitle=program
  } else if (e.kind === 'mint') {
    title = 'Émission'
    subtitle = 'Création de KIWI'
    to = e.recipient
  } else if (e.kind === 'fund') {
    title = 'Crédit initial'
    subtitle = 'Une fois par adresse'
    to = e.actor
  } else if (e.kind === 'proposal') {
    title = 'Proposition Compute'
    subtitle = program
  } else if ((e.kind === 'call' && e.operation === 'transfer') || e.kind === 'invoicePay' || e.kind === 'joinOpen') {
    from = e.actor
    to = e.kind === 'call' ? e.recipient : e.to
    if (e.kind === 'call') {
      title = signer ? 'Envoi' : 'Réception'
      subtitle = to === 'kc:treasury' ? 'Trésorerie Kiwi' : 'Transfert de KIWI'
    }
  } else if (e.kind === 'shieldApprove' && e.settled && e.to === address) {
    // The funds come from the reserve, never from the approving guardian.
    title = 'Réception'
    subtitle = 'Réserve Shield'
    to = address
  } else if (['call','tide','join'].includes(e.kind)) {
    if (e.kind === 'call') {
      title = program
      subtitle = e.recipients ? 'Paiement réparti' : 'Calcul Compute'
    }
    if (e.kind === 'join' && !signer) title = 'Remboursement'
    const recipients = e.kind === 'join' ? e.participants.slice(0,-1) : e.kind === 'tide' ? e.payees : e.recipients
    if (recipients && amount) {
      const values = e.kind === 'join' ? e.refunds : e.kind === 'tide' ? e.paid : e.values
      const others = new Set(recipients.filter((a,i)=>a !== e.actor && values[i] > 0))
      from = e.actor
      to = signer ? (others.size === 1 ? [...others][0] : null) : address
      if (others.size > 1) fields.push(['Destinataires',String(others.size)])
    }
  } else if (principal < 0) {
    from = e.actor
  } else if (principal > 0) {
    to = address
  }
  const issuedWEE=signer&&e.kind==='mint'?e.amount:null
  const budgetPay=signer&&e.kind==='seasonPay'?e.amount:null
  return {title,subtitle,direction,amount,fee,net,...(rows?.length?{rows}:{}),...(token?{token}:{}),reward,deferred,released,from,to,fields:onlyHarvest||onlyStake?[]:fields,stakePaid,onlyStake,
    harvest,issuedWEE,budgetPay,onlyHarvest:!!onlyHarvest}
}
