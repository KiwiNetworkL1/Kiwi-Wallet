// Local UI for deterministic, typed operations. No raw transaction editor.
// Values from the network are validated by rpc.js before reaching this view.
import {unitText,unitInput,paymentOrder,transferTerms,refId,pairPolicy,splitProgram} from './actions.js'
import {objectives,choices,noteRef} from './extra.js'
import {illustration} from './art.js'
import {positionAsset,parseAmount} from './rpc.js'
export const captions=Object.freeze({
 swap:'Proposer un échange',fill:'Accepter l’échange',swapCancel:'Retirer l’offre',
 vaultDeposit:'Alimenter le compte',assetMint:'Émettre des unités',assetBurn:'Détruire des unités',assetSeal:'Clôturer l’émission',
 stream:'Versement continu',escrow:'Ouvrir un séquestre',resolve:'Régler le séquestre',campaign:'Créer une collecte',pledge:'Participer',settleCampaign:'Clôturer la collecte',
 joinOpen:'Partager une dépense',join:'Prendre ma part',shareReceipt:'Partager la dépense',bill:'Créer une facture',invoicePay:'Régler la facture',billCancel:'Annuler la facture',
 oracleCreate:'Publier une donnée',oracleUpdate:'Actualiser la donnée',roots:'Vote Roots',delegateRewards:'Déléguer mes gains',
 pollCreate:'Créer une consultation',pollVote:'Voter',pollClose:'Clore le vote',note:'Créer un billet',pip:'Payer par billet',pipIndex:'Indexer le paiement',pipCancel:'Libérer le billet',noteCash:'Encaisser le billet',
 cover:'Couvrir le paiement',settleCover:'Régler la couverture',sponsor:'Parrainer les frais',
 vaultCreate:'Compte partagé',vaultPropose:'Proposer un paiement',vaultVote:'Approuver',vaultExecute:'Exécuter',
 moduleCreate:'Créer un partage',moduleRun:'Payer à parts égales',
 bundle:'Envoi groupé',refund:'Rembourser',schedule:'Programmer',
 collect:'Encaisser',cancel:'Annuler le programme',assetCreate:'Créer un actif',assetSend:'Envoyer un actif'
})
const raw=(data,k)=>String(data.get(k)??'').trim()
function whole(text,min,max,code){
 if(!/^\d{1,13}$/.test(text)||+text<min||+text>max)throw Error(code)
 return +text
}
function scheduleStart(data){
 const start=+new Date(raw(data,'start'))
 if(!Number.isFinite(start)||start<=Date.now())throw Error('SCHEDULE_TIME')
 return start
}
export function orderFromForm(state,kind,data,version){
 const actor=state.account.address
 const body={chainId:'kiwi-devnet-1',kind,nonce:state.account.nonce}
 const recipient=()=>raw(data,'peer')
 const ref=raw(data,'ref')
 const amount=()=>parseAmount(raw(data,'units'))
 const until=()=>{const t=+new Date(raw(data,'until'));if(!Number.isFinite(t)||t<=Date.now())throw Error('SCHEDULE_TIME');return t}
 let fee=kind==='pip'?state.sapCost?.fee:kind==='pipCancel'?0:65
 const sponsorRef=raw(data,'sponsor')
 if(sponsorRef)body.sponsorRef=sponsorRef
 if(kind==='swap'){
  const give=raw(data,'give'),want=raw(data,'want')
  const units=(id,key)=>id==='KIWI'?parseAmount(raw(data,key)):unitInput(raw(data,key),positionAsset(state,id)?.decimals)
  Object.assign(body,{give,want,amount:units(give,'units'),price:units(want,'price'),until:until(),to:recipient()||null})
 }else if(['fill','swapCancel'].includes(kind))body.ref=ref
 else if(['assetBurn','assetMint'].includes(kind)){
  const a=positionAsset(state,ref)
  if(!a)throw Error('OBJECT')
  Object.assign(body,{ref,amount:unitInput(raw(data,'units'),a.decimals)})
  if(kind==='assetMint')body.to=recipient()
 }else if(['assetSeal','settleCampaign','billCancel','pollClose','noteCash','shareReceipt','pipIndex','pipCancel','settleCover'].includes(kind))body.ref=ref
 else if(['vaultDeposit','pledge'].includes(kind))Object.assign(body,{ref,amount:amount()})
 else if(kind==='invoicePay')Object.assign(body,{ref,amount:amount(),office:whole(raw(data,'office')||'0',0,1,'QUOTA')})
 else if(kind==='stream')Object.assign(body,{to:recipient(),amount:amount(),start:scheduleStart(data),end:+new Date(raw(data,'end'))})
 else if(kind==='escrow')Object.assign(body,{to:recipient(),arbiter:raw(data,'second'),amount:amount(),until:until()})
 else if(kind==='resolve'){
  const option=raw(data,'release')
  if(!['yes','no'].includes(option))throw Error('ESCROW')
  Object.assign(body,{ref,release:option==='yes'})
 }else if(kind==='campaign')Object.assign(body,{goal:parseAmount(raw(data,'goal')),until:until()})
 else if(kind==='joinOpen')Object.assign(body,{to:recipient(),amount:amount()})
 else if(kind==='join')Object.assign(body,{ref,version})
 else if(kind==='bill')Object.assign(body,{reference:raw(data,'reference'),cap:amount(),quotaA:amount(),until:until()})
 else if(kind==='oracleCreate'||kind==='oracleUpdate')Object.assign(body,{...(kind==='oracleCreate'?{label:raw(data,'label')}:{ref}),value:whole(raw(data,'number'),0,1e12,'ORACLE'),until:until()})
 else if(kind==='roots')body.objective=raw(data,'objective')
 else if(kind==='pollCreate')Object.assign(body,{question:raw(data,'question'),until:until()})
 else if(kind==='pollVote')Object.assign(body,{ref,choice:raw(data,'choice')})
 else if(kind==='delegateRewards'){
  if(raw(data,'revoke')==='yes')Object.assign(body,{to:null,bps:0,through:0})
  else Object.assign(body,{to:recipient(),bps:unitInput(raw(data,'percent'),2),through:state.season?.number+whole(raw(data,'duration'),1,52,'DELEGATION')})
 }else if(kind==='note')Object.assign(body,{amount:amount(),guardians:data.getAll('peer').map(a=>a.trim())})
 else if(kind==='pip'||kind==='cover')Object.assign(body,{ref,to:recipient(),amount:amount()})
 else if(kind==='sponsor')Object.assign(body,{to:recipient(),amount:amount(),max:parseAmount(raw(data,'max')),until:until()})
 else if(kind==='vaultCreate'){
  body.amount=parseAmount(raw(data,'units'))
  body.policy=pairPolicy(actor,recipient(),parseAmount(raw(data,'limit')))
 }else if(kind==='vaultPropose'){
  body.ref=ref;body.change={type:'payment',to:recipient(),amount:parseAmount(raw(data,'units'))}
 }else if(kind==='vaultVote'||kind==='vaultExecute'){
  body.ref=ref
 }else if(kind==='moduleCreate'){
  body.name='Split 50/50'
  body.public=true
  body.program=splitProgram(recipient(),raw(data,'second'))
 }else if(kind==='moduleRun'){
  body.ref=ref;body.version=version
  body.spendLimit=parseAmount(raw(data,'units'))
  body.args=[body.spendLimit]
 }else if(kind==='bundle'){
  const addresses=data.getAll('peer')
  const amounts=data.getAll('units')
  if(addresses.length!==amounts.length||addresses.length<2||addresses.length>32)throw Error('BUNDLE')
  body.actions=addresses.map((a,i)=>({kind:'pay',to:a.trim(),amount:parseAmount(amounts[i])}))
  fee*=body.actions.length
 }else if(kind==='refund'){
  Object.assign(body,{ref,amount:parseAmount(raw(data,'units'))})
 }else if(kind==='schedule'){
  const count=whole(raw(data,'count'),1,120,'SCHEDULE')
  Object.assign(body,{to:recipient(),amount:parseAmount(raw(data,'units')),start:scheduleStart(data),
   interval:count===1?0:whole(raw(data,'minutes'),1,525600,'SCHEDULE')*60000,count})
 }else if(kind==='assetCreate'){
  const decimals=whole(raw(data,'decimals'),0,6,'ASSET_AMOUNT')
  Object.assign(body,{symbol:raw(data,'symbol').toUpperCase(),decimals,
   amount:unitInput(raw(data,'units'),decimals),cap:unitInput(raw(data,'cap'),decimals),transferable:data.has('transferable')})
 }else if(kind==='assetSend'){
  const asset=positionAsset(state,ref)
  if(!asset?.transferable)throw Error('NON_TRANSFERABLE')
  const amount=unitInput(raw(data,'units'),asset.decimals)
  if(amount>asset.balance)throw Error('ASSET_FUNDS')
  Object.assign(body,{ref,amount,to:recipient()})
 }else if(kind==='collect'||kind==='cancel')body.ref=ref
 else throw Error('TRANSACTION')
 return paymentOrder(actor,{...body,...transferTerms('',fee)}).body
}
export function nativeUI({btn,ico,dRow,esc,field,primary,kiwi,fmt,copyBox,networkLabel,sheetAction}){
 const number=(name,placeholder,extra='')=>'<input name="'+name+'" inputmode="numeric" autocomplete="off" pattern="[0-9]+" required placeholder="'+placeholder+'" '+extra+'>'
 const address=()=>'<input name="peer" autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off" maxlength="66" placeholder="Adresse kc…" required>'
 const amount=()=>'<input name="units" inputmode="decimal" autocomplete="off" maxlength="24" placeholder="0,00" required>'
 const cash=n=>kiwi(n)+' KIWI'
 const date=t=>new Date(t).toLocaleString('fr-FR',{dateStyle:'medium',timeStyle:'medium'})
 const step=(i,remove=true)=>'<fieldset class="pay-row"><legend>Destinataire '+i+'</legend>'+
   '<label class="field"><span>Adresse</span>'+address()+'</label><label class="field"><span>Montant en KIWI</span>'+amount()+'</label>'+
   (remove?btn('remove-pay',ico('x',16)+'Retirer','text-button'):'')+'</fieldset>'
 function form(mode,ref,state){
  const target=field('Destinataire',address())
  const money=field('Montant en KIWI',amount())
  const label=({vaultPropose:'Identifiant de la trésorerie',vaultVote:'Identifiant de la proposition',vaultExecute:'Identifiant de la proposition',moduleRun:'Identifiant du module'})[mode]
  const object=noteRef(ref)?'<input type="hidden" name="ref" value="'+ref+'"><div class="op-fixed"><small>'+esc(label||'Référence')+'</small><code>'+ref+'</code></div>':field(label||'Identifiant de la transaction','<input name="ref" autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off" maxlength="64" value="'+(refId(ref)?ref:'')+'" required>')
  let content=''
  const dateInput=(name,title)=>field(title,'<input type="datetime-local" name="'+name+'" required>')
  const until=dateInput('until','Fin, heure locale')
  const start=dateInput('start','Début, heure locale')
  const other=address().replace('"peer"','"second"')
  const text=(name,title,len)=>field(title,'<input name="'+name+'" required maxlength="'+len+'" autocomplete="off">')
  const select=(name,title,options)=>field(title,'<select name="'+name+'" required><option value="" disabled selected>Choisir</option>'+Object.entries(options).map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select>')
  switch(mode){
   case 'swap':{
    const assets=new Map([['KIWI','KIWI']])
    for(const a of [...(state.assets||[]),...(state.portfolio?.items||[]).filter(r=>r.object.type==='asset').map(r=>({...r.object,ref:r.ref}))]){
     if(a.transferable&&refId(a.ref))assets.set(a.ref,esc(a.symbol)+'  '+a.ref.slice(0,7)+'…'+a.ref.slice(-5))
    }
    if(assets.size===1)throw Error('NO_SWAP_ASSET')
    const currency=(n,title,id)=>field(title,'<select name="'+n+'" required>'+Array.from(assets,([v,t])=>'<option value="'+v+'"'+(id===v?' selected':'')+'>'+t+'</option>').join('')+'</select>')
    const token=assets.has(ref)?ref:Array.from(assets.keys())[1],isHolder=positionAsset(state,token)?.balance>0
    content=currency('give','Je réserve',isHolder?token:'KIWI')+field('Quantité offerte',amount())+
     currency('want','Je demande',isHolder?'KIWI':token)+field('Quantité totale demandée',amount().replace('"units"','"price"'))+
     until+field('Acheteur autorisé, facultatif',address().replace(' required',''))+
     '<small>Sans adresse, toute personne qui connaît l’offre peut l’accepter. Pour récupérer les fonds après expiration, retire l’offre.</small>'
    break
   }
   case 'vaultDeposit':case 'pledge':content=object+money;break
   case 'stream':content=target+money+start+dateInput('end','Fin, heure locale')+'<small>La somme est réservée dès la signature. Le bénéficiaire peut retirer la part acquise au fil du temps.</small>';break
   case 'escrow':content=target+field('Arbitre',other)+money+until+'<small>Avant la date limite, tu peux libérer le paiement. L’arbitre peut aussi trancher. Après cette date, seul le retour des fonds est possible.</small>';break
   case 'resolve':content=object+select('release','Destination',{yes:'Verser au bénéficiaire',no:'Rendre à l’émetteur'});break
   case 'campaign':content=field('Objectif en KIWI',amount().replace('"units"','"goal"'))+until+'<small>À la clôture, la collecte te revient si l’objectif est atteint. Sinon chaque participant est remboursé.</small>';break
   case 'joinOpen':content=target+money+'<small>Tu règles le total. Chaque participant suivant rembourse sa part aux précédents.</small>';break
   case 'bill':content=text('reference','Référence publique',64)+money+until;break
   case 'invoicePay':content=object+money+(state.portfolio?.items?.find(x=>x.ref===ref)?.object?.remaining?.[1]?select('office','Quota',{0:'A',1:'B'}):'');break
   case 'oracleCreate':case 'oracleUpdate':content=(mode==='oracleCreate'?text('label','Nom public',48):object)+field('Valeur entière',number('number','0'))+until+'<small>Durée maximale de 24 heures.</small>';break
   case 'roots':content=select('objective','Priorité de répartition',objectives)+'<small>Le poids de ton vote correspond aux KIWI en staking.</small>';break
   case 'pollCreate':content=text('question','Question publique',128)+until+'<small>Vote consultatif de 1 minute à 30 jours. Les poids sont fixés à la création.</small>';break
   case 'pollVote':content=object+select('choice','Ton vote public',choices);break
   case 'delegateRewards':content=target+field('Part des gains en %',amount().replace('"units"','"percent"'))+field('Durée en saisons',number('duration','1 à 52','value="1"'))+'<small>Seuls les gains ordinaires sont partagés, dès la prochaine saison. Les deux comptes doivent avoir du staking.</small>';break
   case 'note':content=Array.from({length:4},(_,i)=>'<label class="field"><span>Gardien '+(i+1)+'</span>'+address()+'</label>').join('')+money+'<small>Quatre gardiens distincts sont nécessaires. Trois votes certifient le paiement.</small>';break
   case 'pip':case 'cover':content=object+target+money;break
   case 'sponsor':content=target+field('Budget en KIWI',amount())+field('Maximum par opération en KIWI',amount().replace('"units"','"max"'))+until;break
   case 'assetMint':case 'assetBurn':{
    const a=positionAsset(state,ref)
    if(!a)throw Error('OBJECT')
    content=object+(mode==='assetMint'?target:'')+field('Quantité de '+esc(a.symbol),amount())
    break
   }
   case 'join':case 'shareReceipt':case 'settleCampaign':case 'assetSeal':case 'billCancel':case 'pollClose':case 'noteCash':case 'pipIndex':case 'pipCancel':case 'settleCover':content=object;break
   case 'vaultCreate':
    content=field('Deuxième signataire',address())+field('Dépôt initial en KIWI',amount())+field('Plafond par jour en KIWI',amount().replace('"units"','"limit"'))+
      '<small>Les deux signatures seront nécessaires pour dépenser les fonds. Conservez les deux sauvegardes séparément.</small>'
    break
   case 'vaultPropose':content=object+target+money;break
   case 'vaultVote':case 'vaultExecute':content=object;break
   case 'moduleCreate':
    content=field('Premier bénéficiaire',address())+field('Second bénéficiaire',address().replace('"peer"','"second"'))+
     '<small>Chaque appel répartit la somme entre deux adresses fixes. Le dernier WEE revient au second bénéficiaire si la somme est impaire.</small>'
    break
   case 'moduleRun':content=object+money;break
   case 'bundle':
    content='<div class="pay-rows">'+step(1,false)+step(2,false)+'</div>'+
      btn('add-pay',ico('plus',16)+'Ajouter un destinataire','secondary')+'<small>Un seul envoi pour 2 à 32 adresses distinctes. Frais de 65 WEE par adresse.</small>'
    break
   case 'refund':
    content=object+money+'<small>Le remboursement reviendra à l’expéditeur du transfert d’origine.</small>'
    break
   case 'schedule':
    content=target+field('Montant par échéance en KIWI',amount())+
     field('Premier versement, heure locale','<input type="datetime-local" name="start" required>')+
     field('Nombre de versements',number('count','1 à 120','value="1" maxlength="3"'))+
     '<div id="repeat" hidden>'+field('Intervalle en minutes',number('minutes','1 à 525600','value="1440" maxlength="6" disabled'))+'</div>'+
     '<small>Le total est réservé dès la signature. À chaque échéance, une opération d’encaissement verse les fonds au bénéficiaire.</small>'
    break
   case 'assetCreate':
    content=field('Symbole','<input name="symbol" required autocapitalize="characters" spellcheck="false" autocomplete="off" minlength="2" maxlength="10" placeholder="EXM">')+
     field('Décimales',number('decimals','0 à 6','value="0" maxlength="1"'))+
     field('Quantité initiale',amount())+field('Plafond de création',amount().replace('"units"','"cap"'))+
     '<label class="check-line"><input type="checkbox" name="transferable" checked>Transferts autorisés</label>'
    break
   case 'assetSend':{
    const asset=positionAsset(state,ref)
    if(!asset?.transferable)throw Error('NON_TRANSFERABLE')
    content='<input type="hidden" name="ref" value="'+ref+'"><div class="pairs">'+
     dRow('Actif',esc(asset.symbol))+dRow('Disponible',unitText(asset.balance,asset.decimals))+'<code>'+ref+'</code></div>'+
     target+field('Quantité de '+esc(asset.symbol),amount())
    break
   }
   case 'schedule-open':content=object;break
   default:throw Error('TRANSACTION')
  }
  if(['bundle','refund','assetSend','moduleRun'].includes(mode)){
    const pools=state.portfolio?.items?.filter(({object:o})=>o.type==='sponsor'&&o.to===state.account.address&&!o.closed&&o.remaining>=65&&o.max>=65&&o.until>Date.now())||[]
    if(pools.length)content+=field('Règlement des frais','<select name="sponsor"><option value="">Mon solde</option>'+pools.map(({ref,object:o})=>'<option value="'+ref+'">'+o.owner.slice(0,8)+'…'+o.owner.slice(-5)+'  '+fmt(o.remaining)+' WEE</option>').join('')+'</select>')
  }
  return '<form id="native" data-mode="'+mode+'">'+illustration(mode,true)+content+primary(mode==='schedule-open'?'Consulter':'Vérifier')+'</form>'
 }
 function summary({body:b,order:o,fee,balance,actor}){
  let text=dRow('Réseau',networkLabel)+dRow('Compte','')+'<code>'+actor+'</code>'
  if(b.ref)text+=dRow('Identifiant','')+'<code>'+b.ref+'</code>'
  function pay(peer,label='Vers'){return dRow(label,'')+'<code>'+peer+'</code>'}
  if(o.sponsor)text+=pay(o.sponsor,'Frais pris en charge par')+pay(b.sponsorRef,'Réserve')
  const k=b.kind
  if(o.offer){
   const f=o.offer,accept=k==='fill',cancel=k==='swapCancel'
   const side=(label,asset,id,n)=>dRow(label,unitText(n,asset.decimals)+' '+esc(asset.symbol))+
    (id==='KIWI'?'':pay(id,'Identifiant de l’actif')+pay(asset.owner,'Émetteur'))
   text+=side(cancel?'À récupérer':accept?'Je reçois':'Je réserve',o.give,f.give,f.amount)
   if(!cancel)text+=side(accept?'Je verse':'Je demande',o.want,f.want,f.price)+dRow('Expiration',date(f.until))
   if(accept)text+=pay(f.owner,'Vendeur')
   if(k==='swap')text+=f.to?pay(f.to,'Acheteur autorisé'):dRow('Accès','Ouvert à tous')
  }else if(k==='vaultDeposit')text+=pay(o.vault,'Compte partagé')+pay(o.account.policy.owners.find(x=>x!==actor),'Cosignataire')+dRow('Dépôt',cash(b.amount))
  else if(['assetMint','assetBurn','assetSeal'].includes(k)){
    text+=dRow('Actif',esc(o.asset.symbol))+pay(o.asset.owner,'Émetteur')+(b.to?pay(b.to):'')+
     (b.amount?dRow('Unités',unitText(b.amount,o.asset.decimals)):'')+(k==='assetMint'?'':'<p>'+(k==='assetBurn'?'Les unités détruites ne pourront pas être récupérées.':'La clôture de l’émission est définitive.')+'</p>')
  }else if(k==='stream')text+=pay(b.to)+dRow('Réservé',cash(b.amount))+dRow('Début',date(b.start))+dRow('Fin',date(b.end))
  else if(k==='escrow')text+=pay(b.to)+pay(b.arbiter,'Arbitre')+dRow('Réservé',cash(b.amount))+dRow('Échéance',date(b.until))
  else if(k==='resolve'||k==='settleCover')text+=pay(o.to,'Versement')+dRow('Montant',cash(o.amount))
  else if(k==='campaign')text+=dRow('Objectif',cash(b.goal))+dRow('Fin',date(b.until))
  else if(k==='pledge'||k==='settleCampaign')text+=pay(o.record.owner,'Organisateur')+dRow(k==='pledge'?'Engagement':o.success?'Versement':'Remboursements',cash(b.amount??o.amount))+dRow('Objectif',cash(o.record.goal))
  else if(k==='joinOpen')text+=pay(b.to)+dRow('Avance',cash(b.amount))
  else if(k==='join')text+=dRow('Ta part',cash(o.amount))+o.refunds.map((n,i)=>pay(o.participants[i],cash(n))).join('')
  else if(k==='shareReceipt')text+=pay(o.to,'Paiement déjà effectué')+dRow('À partager',cash(o.amount))+'<p>Le paiement ne pourra plus être remboursé par la fonction de remboursement.</p>'
  else if(k==='bill')text+=dRow('Référence',esc(b.reference))+dRow('Total',cash(b.cap))+dRow('Fin',date(b.until))
  else if(k==='billCancel'||k==='invoicePay')text+=dRow('Facture',esc(o.record.reference||'Kiwi'))+pay(o.record.owner,'Émetteur')+(b.amount?dRow('Paiement',cash(b.amount))+dRow('Quota',b.office?'B':'A'):'')
  else if(k.startsWith('oracle'))text+=dRow('Source',esc(b.label||o.record.label))+dRow('Valeur',fmt(b.value))+dRow('Fin',date(b.until))
  else if(k==='roots')text+=dRow('Vote',objectives[b.objective])
  else if(k.startsWith('poll'))text+=dRow('Question',esc(b.question||o.record.question))+dRow('Clôture',date(b.until||o.record.until))+(b.choice?dRow('Vote public',choices[b.choice]):'')
  else if(k==='delegateRewards')text+=b.to?pay(b.to,'Bénéficiaire')+dRow('Part des gains',fmt(b.bps/100)+' %')+dRow('Dernière saison incluse',fmt(b.through)):dRow('Délégation','Révocation')
  else if(k==='note')text+=dRow('Billet',cash(b.amount))+b.guardians.map(a=>pay(a,'Gardien')).join('')
  else if(k==='noteCash')text+=dRow('Encaissement',cash(o.amount))
  else if(k==='pip'||k==='cover')text+=pay(b.to)+dRow(k==='pip'?'Paiement':'Montant couvert',cash(b.amount))+(k==='cover'?'<p>La couverture revient au bénéficiaire si l’ordre expire sans certification.</p>':'')
  else if(k==='pipCancel'||k==='pipIndex')text+=pay(o.record.recipient,'Bénéficiaire')+dRow('Ordre',cash(o.record.amount))
  else if(k==='sponsor')text+=pay(b.to)+dRow('Budget',cash(b.amount))+dRow('Maximum',cash(b.max))+dRow('Fin',date(b.until))
  else if(b.kind==='vaultCreate'){
   text+=pay(b.policy.owners[1],'Deuxième signataire')+dRow('Seuil','2 sur 2')+dRow('Plafond par jour',cash(b.policy.limit))+dRow('Dépôt',cash(b.amount))
  }else if(b.kind.startsWith('vault')){
   text+=pay(o.vault,'Trésorerie')+pay(o.account.policy.owners.find(a=>a!==actor),'Cosignataire')+
    dRow('Solde partagé',cash(o.account.balanceWEE))+pay(o.to,'Bénéficiaire')+dRow('Paiement',cash(o.amount))
  }else if(b.kind.startsWith('module')){
   const program=b.program||o.program
   if(b.kind==='moduleRun')text+=pay(o.creator,'Auteur')+dRow('État du module','#'+fmt(b.version))+dRow('Dépense maximale',cash(b.spendLimit))
   text+=pay(program[5][2],'Premier bénéficiaire')+pay(program[6][2],'Second bénéficiaire')+
    (o.payments?dRow('Première part',cash(o.payments[0].amount))+dRow('Seconde part',cash(o.payments[1].amount)):dRow('Partage public','50 / 50'))+
    '<details><summary>Programme</summary><code>'+esc(JSON.stringify(program))+'</code></details>'
  }else if(b.kind==='bundle'){
   text+=b.actions.map((row,i)=>dRow('Destinataire '+(i+1),cash(row.amount))+'<code>'+row.to+'</code>').join('')+dRow('Total',cash(-o.principal))
  }else if(b.kind==='schedule'){
   text+=pay(b.to)+dRow('Premier versement',date(b.start))+dRow('Par versement',cash(b.amount))+dRow('Échéances',b.count)+
     (b.count>1?dRow('Intervalle',fmt(b.interval/60000)+' min'):'')+dRow('Total réservé',cash(-o.principal))
  }else if(b.kind==='assetCreate'){
   text+=dRow('Symbole',esc(b.symbol))+dRow('Quantité',unitText(b.amount,b.decimals))+dRow('Plafond',unitText(b.cap,b.decimals))+
    dRow('Décimales',b.decimals)+dRow('Transferts',b.transferable?'Autorisés':'Interdits')
  }else if(b.kind==='assetSend'){
   text+=pay(b.to)+dRow('Quantité',unitText(b.amount,o.asset.decimals)+' '+esc(o.asset.symbol))+pay(o.asset.owner,'Émetteur')
  }else{
   text+=pay(o.to)+dRow(b.kind==='collect'?'Minimum à verser':'Montant',cash(o.amount))
  }
  if(b.kind==='cancel'&&o.schedule.type!=='sponsor')text+=pay(o.schedule.to,'Bénéficiaire')+dRow('Déjà acquis à verser',cash(o.vestedWEE))
  const note=b.kind==='vaultCreate'?'<p>Si un signataire perd sa clé, les fonds resteront bloqués. Aucun tiers ne peut récupérer cette trésorerie.</p>':
   ['vaultVote','vaultPropose'].includes(b.kind)?'<p>Une fois les deux signatures réunies, le paiement pourra être exécuté par un tiers.</p>':
   b.kind==='cancel'&&o.schedule.type!=='sponsor'?'<p>Les échéances acquises à la validation seront versées au bénéficiaire. Seul le reste te revient.</p>':b.kind==='collect'?'<p>Le bénéficiaire reçoit toutes les échéances dues à la validation. Tu règles les frais.</p>':''
  return illustration(k,true)+'<div class="pairs">'+text+dRow('Frais maximaux',fmt(fee)+' WEE')+dRow('Valide jusqu’au',date(b.validUntil))+
   dRow('Solde estimé',cash(balance))+'</div>'+note+btn('native-sign',ico('check')+'Signer et confirmer')+btn('cancel','Annuler','text-button wide')
 }
 return {form,summary,step,date}
}
