import {eventTitle} from './details.js'
import {objectNames,isPair,split} from './positions.js'
import {earned,objectives,choices,noteRef} from './extra.js'
import {unitText,walletAddress,refId} from './actions.js'
import {illustration} from './art.js'
import {captions} from './forms.js'
const outcomes={approved:'Adoptée',rejected:'Rejetée',tie:'Égalité',noQuorum:'Quorum non atteint'}
const pipState={pending:'En attente',open:'Certifié',indexed:'Indexé',cancelled:'Expiré'}
const groups=[
 ['vaultCreate','Compte partagé','Kiwi Accounts'],['bundle','Envoi groupé','Kiwi Bundle'],
 ['schedule','Programmer','Kiwi Clock'],['assetCreate','Créer un actif','Kiwi Assets'],
 ['moduleCreate','Partage 50/50','Kiwi Modules'],['joinOpen','Frais partagés','Kiwi Join']
]
const others=[
 ['Paiements',['refund','bill','swap','stream','campaign','escrow','sponsor']],
 ['Staking et Sap',['stake','roots','delegateRewards','pollCreate','note']],
 ['Données et modules',['oracleCreate','moduleRun']],
 ['Par identifiant',['schedule-open','vaultDeposit','vaultPropose','vaultVote','vaultExecute']]
]
const labels={stake:'Staking et garanties Sap','schedule-open':'Suivre un programme'}
export function toolsView({btn,ico}){
 const grid=groups.map(([go,title,brand])=>btn(go,illustration(go)+'<b>'+title+'</b><small>'+brand+'</small>','op-card')).join('')
 const rows=others.map(([heading,items])=>'<details class="op-group"><summary>'+heading+ico('chevron-down',18)+'</summary>'+items.map(go=>btn(go,illustration(go)+'<span>'+(labels[go]||captions[go])+'</span>'+ico('chevron-right',17),'row')).join('')+'</details>').join('')
 return '<div class="op-grid">'+grid+'</div>'+btn('object-open',ico('scan-line',19)+'Ouvrir un lien ou identifiant','secondary')+'<section class="list op-menu">'+rows+'</section>'
}
export function info(row,actor,now=Date.now()){
 const {object:o}=row,k=o.type
 let name=objectNames[k],status=o.closed?'Clôturé':'En cours',attention=false,amount,peer
 const expired=o.until&&o.until<=now
 switch(k){
 case 'vault':
  peer=o.policy.owners.find(x=>x!==actor)
  status=o.closed?'Fermé':o.policy.threshold+' signature'+(o.policy.threshold===1?'':'s')+' sur '+o.policy.owners.length
  amount=row.balanceWEE
  break
 case 'proposal':
  if(o.change.type==='payment'){amount=o.change.amount;peer=o.change.to}
  status=o.closed?'Clôturée':now>=o.expires?'Expirée':o.ready!==null?(o.ready<=now?'À exécuter':'En attente'):o.votes.includes(actor)?'Signature attendue':'À approuver'
  if(row.parent&&(!row.parent.object.policy.owners.includes(actor)||!isPair(row.parent.object)||row.parent.object.epoch!==o.epoch||row.parent.object.closed||o.recovery||o.change.type!=='payment')&&!o.closed)status='Lecture seule'
  attention=['À exécuter','À approuver'].includes(status)
  break
 case 'module':name=split(o)?'Partage 50/50':'Module';status=o.version+' exécution'+(o.version===1?'':'s');break
 case 'asset':name=o.symbol;status=o.sealed?'Émission close':o.owner===actor?'Émetteur':'Détenteur';break
 case 'stream':case 'schedule':{
  const due=earned(o,now)-o.claimed
  peer=o.owner===actor?o.to:o.owner
  amount=o.closed?o.claimed:o.total-o.claimed
  status=o.cancelled?'Annulé':o.closed?'Versé':due>0?'À verser':o.owner===actor?'À venir':'À recevoir'
  attention=due>0&&!o.closed&&o.to===actor
  break
 }
 case 'poll':status=o.closed?outcomes[o.result]||'Terminée':expired?'À clôturer':'Vote ouvert';break
 case 'join':amount=o.total;status=o.participants.length+' / 8 participants';break
 case 'invoice':amount=o.remaining[0]+o.remaining[1];status=o.closed?'Annulée':!amount?'Réglée':expired?'Expirée':'À régler';break
 case 'escrow':amount=o.amount;status=o.closed?(o.released?'Versé':'Restitué'):expired?'À restituer':'En réserve';break
 case 'campaign':amount=o.raised;status=o.closed?(o.success?'Financée':'Remboursée'):expired||o.goal===o.raised?'À clôturer':'Ouverte';break
 case 'oracle':name=o.label;status=expired?'Expirée':'Valeur publiée';break
 case 'note':amount=o.amount;status=o.spent?'Encaissé ou utilisé':o.pending?'Engagé':'Disponible';break
 case 'pip':amount=o.amount;status=pipState[o.status];attention=o.status==='pending'&&o.guardians.includes(actor)&&!o.votes.some(x=>x.guardian===actor);break
 case 'cover':amount=o.amount;break
 case 'sponsor':amount=o.remaining;status=o.closed?'Clôturée':expired?'Expirée':'Ouverte';break
 case 'swap':
  status=o.closed?(o.taker===o.owner?'Retirée':'Acceptée'):expired?'Expirée':o.to?'Offre réservée':'Offre publique'
  attention=!o.closed&&(expired?o.owner===actor:o.to===actor)
  peer=o.owner===actor?o.to:o.owner
  break
 }
 return {name,status,attention,amount,peer}
}

export function portfolioUI({state,actor,hidden,btn,esc,ico,compact,link,party,nameTag,dRow,fmt,value,date,copyBox}){
 const portfolio=state?.portfolio,items=portfolio?.items||[]
 const unit=(o,n)=>hidden?'••••':unitText(n,o.decimals)+' '+esc(o.symbol)
 const group=rows=>rows.length?'<section class="list positions">'+rows.map(row).join('')+'</section>':''
 const shared=items.filter(x=>x.object.type==='vault')
 function row(r){
  const o=r.object,{name,peer,status,attention,amount}=info(r,actor)
  const right=o.type==='asset'?unit(o,r.balance):amount!=null?value(amount):''
  const sub=peer?nameTag(peer,compact(peer)):compact(r.ref)
  const id=o.type==='vault'?' <small class="vault-id">#'+r.ref.slice(0,6)+'</small>':''
  return btn('position',illustration(o.type)+'<span>'+esc(name)+id+'<small>'+sub+'</small><small class="'+(attention?'positive':'')+'">'+esc(status)+'</small></span>'+
   (right?'<b>'+right+'</b>':'')+ico('chevron-right',16),'row pos-row','data-ref="'+r.ref+'" data-id="'+r.ref+'"')
 }
 const next=portfolio?.nextBefore?btn('positions-more','Charger la suite','text-button wide'):''
 const retry=portfolio?.unavailable?'<div class="status warning">Suivi à actualiser'+btn('positions-retry','Réessayer','text-button')+'</div>':''
 function overview(place){
  if(place==='accounts')return '<div class="heading"><h2>Comptes partagés</h2>'+btn('vaultCreate','Créer','text-button')+'</div>'+retry+group(shared)+next
  const ranked=items.map(row=>({row,attention:info(row,actor).attention}))
  const pending=ranked.filter(x=>x.attention).map(x=>x.row)
  const sorted=pending.concat(ranked.filter(x=>!x.attention).map(x=>x.row))
  if(place==='home'){
   const picks=[...new Set([...pending.slice(0,2),...shared,...sorted.filter(x=>!x.object.closed&&x.object.type!=='asset'&&!x.object.spent)])].slice(0,3)
   return '<div class="heading"><h2>Opérations</h2>'+btn('native-tools',ico('plus',17)+'Nouvelle','text-button')+'</div>'+retry+
    (picks.length?group(picks)+btn('positions','Tout afficher'+ico('chevron-right',16),'text-button wide'):
     '<div class="op-grid home-picks">'+groups.slice(0,2).map(([go,title])=>btn(go,illustration(go)+'<b>'+title+'</b>','op-card')).join('')+'</div>')
  }
  if(!sorted.length&&!retry&&!next)return '<div class="empty">Aucune opération à suivre</div>'
  return retry+group(sorted)+next
 }
 function detail(r){
  const {object:o,ref}=r,k=o.type,now=Date.now(),meta=info(r,actor,now)
  const own=o.owner===actor,expired=o.until&&o.until<=now
  let data='',actions='',parties='',related='',note=''
  let headline=meta.amount==null?'':value(meta.amount)
  function action(mode,label,available=true,extra=''){
   if(available)actions+=btn(mode,label||captions[mode],actions?'secondary':'primary','data-ref="'+ref+'" '+extra)
  }
  const jump=(id,text)=>btn('position',text+ico('chevron-right',16),'secondary','data-ref="'+id+'"')
  function person(label,a){if(walletAddress(a))parties+=party(label,a)}
  const line=(key,v)=>{data+=dRow(key,v)}
  const bar=(n,max)=>{if(!hidden)data+='<progress class="op-progress" value="'+n+'" max="'+max+'"></progress>'}
  const owner=()=>person('Émetteur',o.owner)
  const until=()=>{if(o.until)line('Échéance',date(o.until))}
  switch(k){
  case 'vault':{
   const member=o.policy.owners.includes(actor),supported=isPair(o)&&member&&!o.closed
   const spent=o.day===Math.floor(now/86400000)?o.spent:0
   line('Plafond quotidien',value(o.policy.limit));line('Disponible aujourd’hui',value(Math.min(r.balanceWEE,Math.max(0,o.policy.limit-spent))))
   bar(spent,o.policy.limit)
   action('vaultPropose','Proposer un paiement',supported&&r.balanceWEE>0)
   action('vaultDeposit','Alimenter le compte',supported)
   for(const a of o.policy.owners)person(actor===a?'Toi':'Cosignataire',a)
   if(!isPair(o))note='Politique avancée en lecture seule.'
   const proposals=items.filter(x=>x.object.type==='proposal'&&x.object.vault===ref)
   related='<h2>Propositions</h2>'+(group(proposals)||'<small>Aucune proposition chargée</small>')+next
   break
  }
  case 'proposal':{
   const v=r.parent?.object
   const supported=v&&isPair(v)&&!v.closed&&v.epoch===o.epoch&&!o.recovery&&o.change.type==='payment'
   const member=supported&&v.policy.owners.includes(actor)&&!o.closed&&now<o.expires
   line('Signatures',o.votes.length+' / '+(v?.policy.threshold||'…'));line('Expire le',date(o.expires))
   if(o.change.type==='payment')person('Bénéficiaire',o.change.to)
   if(v)for(const a of v.policy.owners)person(o.votes.includes(a)?'A signé':'En attente',a)
   action('review-direct','Approuver',member&&o.ready===null&&!o.votes.includes(actor),'data-mode="vaultVote"')
   action('review-direct','Exécuter le paiement',member&&o.ready!==null&&o.ready<=now,'data-mode="vaultExecute"')
   if(!supported)note='Cette proposition n’est plus disponible pour signature dans le Wallet.'
   related=jump(o.vault,'Voir le compte partagé')
   break
  }
  case 'asset':
   headline=unit(o,r.balance);line('En circulation',unit(o,o.supply));line('Déjà émis',unit(o,o.issued));line('Plafond',unit(o,o.cap))
   line('Transferts',o.transferable?'Autorisés':'Interdits');bar(o.issued,o.cap);owner()
   action('assetSend','Envoyer',o.transferable&&r.balance>0)
   action('swap',null,o.transferable)
   action('assetMint',null,own&&!o.sealed&&o.issued<o.cap);action('assetBurn',null,r.balance>0)
   action('review-direct','Clôturer l’émission',own&&!o.sealed,'data-mode="assetSeal"')
   break
  case 'module':{
   const p=split(o)
   line('Nom',esc(o.name));line('Exécutions',fmt(o.version));person('Auteur',o.owner)
   if(p){
    person('Première part',p[5][2]);person('Deuxième part',p[6][2])
    action('moduleRun','Verser à parts égales',![p[5][2],p[6][2]].includes(actor))
   }else note='Programme en lecture seule.'
   break
  }
  case 'stream':case 'schedule':{
   const due=o.closed?0:Math.max(0,earned(o,now)-o.claimed)
   line('Total réservé',value(o.total));line('Versé',value(o.claimed));bar(o.claimed,o.total)
   if(k==='schedule'){
    line('Échéances',o.claimed/o.amount+' / '+o.count)
    if(!o.closed)line('Prochaine échéance',date(o.start+o.claimed/o.amount*o.interval))
   }else{line('Début',date(o.start));line('Fin',date(o.end))}
   if(!o.closed)line('Acquis à verser','<span data-earned>'+value(due)+'</span>')
   else if(o.returned)line('Restitué',value(o.returned))
   owner();person('Bénéficiaire',o.to)
   action('collect',o.to===actor?'Encaisser':'Déclencher le versement',!o.closed&&due>0)
   action('cancel-schedule','Arrêter les versements',!o.closed&&own&&o.revocable&&due<o.total)
   break
  }
  case 'join':
   person('Destinataire initial',o.to)
   o.participants.forEach((a,i)=>person('Part de '+value(o.shares[i]),a))
   action('review-direct','Prendre ma part',!o.participants.includes(actor)&&actor!==o.to&&o.participants.length<8&&o.total>o.participants.length,'data-mode="join"')
   break
  case 'campaign':
   line('Objectif',value(o.goal));line('Participations',fmt(o.pledges.length));until();owner();bar(o.raised,o.goal)
   action('pledge',null,!o.closed&&!expired&&o.goal>o.raised&&o.pledges.length<32)
   action('review-direct','Clôturer la collecte',!o.closed&&(expired||o.raised===o.goal),'data-mode="settleCampaign"')
   break
  case 'escrow':
   owner();person('Bénéficiaire',o.to);person('Arbitre',o.arbiter);until()
   action('review-direct','Verser au bénéficiaire',!o.closed&&!expired&&(own||actor===o.arbiter),'data-mode="resolve" data-release="yes"')
   action('review-direct','Restituer à l’émetteur',!o.closed&&(expired||actor===o.to||actor===o.arbiter),'data-mode="resolve" data-release="no"')
   break
  case 'invoice':
   if(o.reference)line('Référence',esc(o.reference))
   line('Total',value(o.cap));line('Réglé',value(o.cap-meta.amount));until();owner()
   action('invoicePay',null,!own&&!o.closed&&!expired&&meta.amount>0)
   action('review-direct','Annuler la facture',own&&!o.closed&&!expired&&meta.amount>0,'data-mode="billCancel"')
   break
  case 'oracle':
   headline=fmt(o.value);line('Publications',o.version);until();owner();action('oracleUpdate',null,own);break
  case 'poll':
   headline=esc(o.question);line('Votants',fmt(o.voters));line('Poids des votes',value(o.turnoutWEE));line('Quorum',value(o.quorumWEE))
   for(const [id,title] of Object.entries(choices))line(title,value(o[id+'WEE']))
   bar(o.turnoutWEE,o.eligibleWEE);until();owner()
   if(r.ballot&&Object.hasOwn(choices,r.ballot.choice))line('Mon vote',choices[r.ballot.choice])
   action('pollVote',null,!o.closed&&!expired&&!r.ballot);action('review-direct','Clore le vote',!o.closed&&expired,'data-mode="pollClose"')
   break
  case 'note':
   owner();o.guardians.forEach(a=>person('Gardien',a))
   action('pip',null,own&&!o.pending&&!o.spent);action('review-direct','Encaisser',own&&!o.pending&&!o.spent,'data-mode="noteCash"')
   if(o.pending)related=jump(o.pending,'Ordre en attente')
   if(refId(o.parent))related+=jump(o.parent,'Paiement d’origine')
   break
  case 'pip':{
   owner();person('Bénéficiaire',o.recipient);line('Votes',o.votes.length+' / 3');line('Expiration','Bloc #'+fmt(o.expires))
   const pending=o.status==='pending',late=state.height+1>=o.expires
   action('pip-review','Voter',pending&&!late&&meta.attention)
   action('review-direct','Indexer le paiement',o.status==='open','data-mode="pipIndex"')
   action('review-direct','Libérer le billet',pending&&late,'data-mode="pipCancel"')
   action('cover','Couvrir le paiement',pending&&state.height+1+3-o.votes.length<o.expires&&!o.cover&&!own&&o.recipient!==actor&&!o.guardians.includes(actor))
   for(const g of o.guardians)person(o.votes.some(x=>x.guardian===g)?'A voté':'Gardien',g)
   if(refId(o.cover))related+=jump(o.cover,'Voir la couverture')
   if(o.status==='open'||o.status==='indexed'){
    if(o.outputs?.[0]===ref+':0')related+=jump(ref+':0','Billet du bénéficiaire')
    if(o.outputs?.[1]===ref+':1')related+=jump(ref+':1','Monnaie rendue')
   }
   if(noteRef(o.input))related+=jump(o.input,'Billet d’origine')
   break
  }
  case 'cover':
   owner();person('Bénéficiaire',o.to);related=jump(o.pip,'Voir l’ordre')
   if(o.closed)person('Versé à',o.paidTo)
   else line('Ordre Sap',pipState[r.certification]||'En attente')
   action('review-direct','Régler la couverture',!o.closed&&['open','indexed','cancelled'].includes(r.certification),'data-mode="settleCover"')
   break
  case 'sponsor':
   owner();person('Bénéficiaire',o.to);line('Par opération',value(o.max));until()
   action('cancel-schedule','Récupérer la réserve',own&&!o.closed&&o.remaining>0)
   break
  case 'swap':
   person('Vendeur',o.owner);person('Acheteur autorisé',o.to)
   if(o.taker!==o.owner)person('Acheteur',o.taker)
   line(own?'Réservé':'Offre',o.give==='KIWI'?value(o.amount):unit(r.give,o.amount))
   line('Prix total',o.want==='KIWI'?value(o.price):unit(r.want,o.price))
   until()
   if(o.give!=='KIWI')related+=jump(o.give,'Actif offert '+compact(o.give))
   if(o.want!=='KIWI')related+=jump(o.want,'Actif demandé '+compact(o.want))
   action('review-direct','Accepter l’échange',!own&&!o.closed&&!expired&&(!o.to||actor===o.to),'data-mode="fill"')
   action('review-direct','Retirer l’offre',own&&!o.closed,'data-mode="swapCancel"')
   break
  }
  const entries=r.activity?.items||[]
  const events=entries.map(e=>'<a class="row pos-log" target="_blank" rel="noopener noreferrer" href="https://scan.kiwinetwork.org/?network=devnet&lang=fr#/tx/'+e.id+'">'+
   illustration(e.kind)+'<span>'+esc(eventTitle(e.kind))+'<small>'+nameTag(e.actor,compact(e.actor))+'</small><small>'+esc(date(e.timestamp))+'</small></span><b>#'+fmt(e.height)+'</b>'+ico('external-link',15)+'</a>').join('')
  return '<div class="detail-hero pos-hero">'+illustration(k,true)+'<small class="'+(meta.attention?'positive':'')+'">'+esc(meta.status)+'</small>'+
   (headline?'<h3>'+headline+'</h3>':'')+'</div>'+(note?'<p>'+note+'</p>':'')+
   (actions?'<div class="buttons">'+actions+'</div>':'')+
   btn('share-position',ico('share-2',17)+'Partager','text-button wide','data-ref="'+ref+'"')+
   (data?'<div class="pairs">'+data+'</div>':'')+related+
   (parties?'<div class="parties">'+parties+'</div>':'')+
   (events?'<h2>Historique</h2><section class="list">'+events+'</section>'+(r.activity.nextBefore?btn('log-more','Voir plus','text-button wide'):''):'')+
   copyBox(ref,'Identifiant')
 }
 return {overview,detail,group}
}
