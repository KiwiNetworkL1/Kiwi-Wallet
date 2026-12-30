import {illustration,playArt} from './art.js'
import {objectNames,objectRef,validPosition} from './positions.js'
import {objectives,earned,noteRef,schema} from './extra.js'
import {portfolioUI,toolsView,info as positionInfo} from './portfolio.js'
import {parsePositionLink,positionLink} from './requests.js'
import {fetchPosition,portfolioAt} from './rpc.js'
import {icons} from './icons.js'
import {vault} from './vault.js'
import {watchHead,mergePage} from './live.js'
import {snapshot,latestHead,welcomeSeason,submit,previewStake,readTestStake,parseAmount,lookupSeed,primarySeeds} from './rpc.js'
import {seedFee,seedPrice,seedKinds,parseSeedRequest,prepareSeed,seedReturn} from './seeds.js'
import {transactionInfo} from './details.js'
import {pixels} from './pixels.js'
import {walletArtwork,faucetArtwork,initMotion} from './motion.js'
import {captions,nativeUI,orderFromForm} from './forms.js'
import {refId,unitText,transferTerms} from './actions.js'
import {createRequest,readRequest} from './requests.js'
import {previewAction,readObject} from './rpc.js'
import {qr,scan,requestQR} from './qr.js'

const app=document.querySelector('#app'),modal=document.querySelector('#modal'),toast=document.querySelector('#toast')
const scanSite='https://scan.kiwinetwork.org/?network=devnet&lang=fr#/'
const testScan=scanSite.replace('network=devnet','network=testnet')
const walletSite='https://wallet.kiwinetwork.org/'
const oldSite=location.hostname==='kiwi-wallet.funnydragonfly16.chatgpt.site'
const chainId='kiwi-devnet-1'
const networkLabel='Devnet'
const $=sel=>document.querySelector(sel)
const esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const ico=(k,n=22)=>`<svg class="icon" aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[k]}</svg>`
const btn=(a,txt,cls='primary',more='')=>`<button type="button" class="${cls}" data-go="${a}" ${more}>${txt}</button>`
const iconButton=(a,i,title)=>btn(a,ico(i),'icon-btn',`aria-label="${title}" title="${title}"`)
const primary=(label,icon='arrow-right')=>`<button type="submit" class="primary">${label} ${ico(icon,20)}</button>`
const field=(label,html)=>{
 // A button inside a wrapping label otherwise becomes part of the input name.
 const key=html.match(/<input [^>]*?name="([a-z]+)"/)?.[1]
 if(!key)return `<label class="field"><span>${label}</span>${html}</label>`
 const id='wallet-field-'+key
 return `<div class="field"><label for="${id}">${label}</label>${html.replace('<input ','<input id="'+id+'" ')}</div>`
}
const secret=(label='Mot de passe',name='password',mode='current-password')=>field(label,`<div class="entry"><input type="password" spellcheck="false" autocorrect="off" autocapitalize="off" maxlength="256" minlength="12" required name="${name}" placeholder="${mode==='new-password'?'12 caractères minimum':'Ton mot de passe'}" autocomplete="${mode}">${iconButton('reveal','eye','Afficher le mot de passe')}</div>`)
const named=name=>field('Nom du compte',`<input type="text" name="label" required maxlength="40" autocomplete="off" placeholder="Nom" value="${esc(name)}">`)
const fmt=n=>n.toLocaleString('fr-FR'),kiwi=n=>(n/1e6).toLocaleString('fr-FR',{maximumFractionDigits:6})
const compact=a=>a.slice(0,7)+'…'+a.slice(-5)
const valid=a=>/^kc[a-f0-9]{64}$/.test(a)&&a!=='kc'+'0'.repeat(64)
const link=(path,label,cls='row')=>`<a href="${scanSite}${path}" class="${cls}" target="_blank" rel="noopener noreferrer">${label}${ico('external-link',17)}</a>`
const brand=`<span class="brand"><img src="kiwi.webp" alt="" width="34" height="34">Kiwi<span>Wallet</span></span>`
const badge=`<span class="net"><i></i> ${networkLabel} public</span>`
// No RPC string becomes a URL or markup. Season numbers start at one,
// and a receipt keeps the season in its own block even across a harvest.
function seasonLink(value,historical=false){
 const n=value?.number
 if(!Number.isSafeInteger(n)||n<1)return ''
 const name=['Jade','Amber','Purple','Frost'][(n-1)%4]
 const label=name+' '+Math.ceil(n/4),tone=name.toLowerCase()
 if(value.label!==label||value.tone!==tone)return ''
 const url=scanSite+'seasons'+(historical?'/'+n:'')
 const title='Saison '+label+' sur KiwiScan'
 return `<a class="season-link" data-tone="${tone}" translate="no" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="${title}" title="${title}"><img width="23" height="23" class="season-orb" data-tone="${tone}" alt="" src="/seasons/${tone}.webp">${label}</a>`
}
let firstVisit
function clearWelcomeSeason(){
 firstVisit?.abort()
 firstVisit=null
}
async function loadWelcomeSeason(){
 const host=document.querySelector('#welcome-season')
 if(view!=='welcome'||!host||seedRequest||active||document.hidden||navigator.onLine===false||firstVisit)return
 const read=firstVisit=new AbortController()
 try{
  const value=await welcomeSeason(read.signal)
  if(!read.signal.aborted&&host.isConnected)host.innerHTML=seasonLink(value)
 }catch{
  // Season availability must never gate wallet creation or restoration.
  if(host.isConnected&&!read.signal.aborted)host.replaceChildren()
 }finally{if(firstVisit===read)firstVisit=null}
}
const mark=walletArtwork
const alertSlot='<div role="alert" class="error"></div>'
const dRow=(key,v)=>`<div class="pair"><span>${key}</span><b>${v}</b></div>`
const sheetAction=(a,i,title,sub='')=>btn(a,ico(i)+`<span>${title}${sub?'<small>'+sub+'</small>':''}</span>`+ico('chevron-right',18),'row')
const localName=a=>vault.list().find(x=>x.address===a)?.name
// A label typed on this device must never impersonate a registered name.
const localLabel=a=>{
 const label=localName(a)
 return /\.kiwi$/i.test(label||'')?'Nom local '+label:label
}
const primaryNames=new Map(),seenNames=new Set()
let labelRequest,labelsQueued=false
const displayName=(a,fallback)=>primaryNames.get(a)||localLabel(a)||fallback
function nameTag(a,fallback='',cls=''){
 if(!valid(a))return esc(a==='kc:treasury'?'Trésorerie Kiwi':fallback)
 const text=displayName(a,fallback)
 return `<span translate="no" class="wallet-name ${cls}" data-wallet-name="${a}" data-fallback="${esc(fallback)}" title="${esc(text)}">${esc(text)}</span>`
}
function paintLabels(){
 for(const el of document.querySelectorAll('[data-wallet-name]')){
  const name=displayName(el.dataset.walletName,el.dataset.fallback)
  if(el.textContent!==name)el.textContent=name
  el.title=name
 }
}
function resetLabels(){
 labelRequest?.abort()
 labelRequest=null
 primaryNames.clear()
 seenNames.clear()
}
function updateLabels(refresh=false){
 if(!active)return
 if(refresh){
  resetLabels()
  paintLabels()
 }
 if(labelsQueued||labelRequest)return
 labelsQueued=true
 queueMicrotask(async()=>{
  labelsQueued=false
  if(!active||document.hidden||labelRequest||navigator.onLine===false)return
  const visible=new Set(Array.from(document.querySelectorAll('[data-wallet-name]'),el=>el.dataset.walletName))
  const pending=[...visible].filter(a=>!seenNames.has(a))
  if(!pending.length)return
  const request=labelRequest=new AbortController()
  try{
   const found=await primarySeeds(pending,request.signal)
   if(request.signal.aborted)return
   for(const a of pending)primaryNames.delete(a)
   for(const [a,name] of found)primaryNames.set(a,name)
   paintLabels()
  }catch{
   // Registry outages never block balances or send forms.
  }finally{
   if(labelRequest===request){
    labelRequest=null
    for(const a of pending)seenNames.add(a)
    // A sheet may have opened or another page may have arrived in flight.
    updateLabels()
   }
  }
 })
}
const avatar=(a,size='')=>`<span aria-hidden="true" class="avatar ${size}">${pixels(a)}</span>`
const balances=new Map()
let assetScroll=0,openAsset='',freshReceipt=''
const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone
let active='',tab='home',state=null,history=[],hidden=false,loading=false,error='',generation=0,controller,camera,timer,lockTimer,deadline=0,promptEvent,review,busy=false,operation=0
// The privacy toggle is the only wallet display preference kept on this device.
try{hidden=localStorage.getItem('kiwi-mask-balance')==='1'}catch{}
let draft={to:'',amount:''},view='welcome',hasMore=false,unknown=null
let incomingPosition=parsePositionLink(location.hash),openPosition=null,operationSheet='',selectedTab='all'
let lastTimedPaint=Date.now(),retryPortfolioAt=0,syncRequired=false,logSequence=0,positionTimer
let requestLink=location.hash?.startsWith('#pay?')?location.hash:''
let seedRequest=location.hash?parseSeedRequest(location.hash):null
let testState=null,checkTestNonce=null
const testChain='kiwi-testnet-1'
const msg={
 AUTHORITY:'Seul l’émetteur peut augmenter la quantité, dans la limite du plafond et avant clôture.',
 DELEGATION:'Choisis de 1 à 52 saisons et une part de 0,01 à 100 %.',
 ACTIVE_BONDS_REQUIRED:'Les deux comptes doivent avoir un dépôt actif.',
 NO_DELEGATION:'Aucune délégation active.',NO_STAKE:'Dépose des KIWI avant de voter.',
 GUARDIANS:'Choisis quatre autres adresses distinctes.',GUARDIAN_PERMISSION:'Un gardien doit encore autoriser ton compte.',
 COVER_PARTIES:'Vérifie le bénéficiaire et les participants de cet ordre.',COVER_LIMIT:'La couverture ne peut dépasser le montant de l’ordre ni 1 KIWI.',
 COVER_TOO_LATE:'Il ne reste plus assez de blocs pour certifier cet ordre.',
 JOIN_DENIED:'Tu ne peux pas rejoindre cette dépense.',SHARED:'Ce paiement a déjà été partagé ou remboursé.',
 BILL:'Vérifie la référence et la date limite.',BILL_CLOSED:'Cette facture est close ou expirée.',QUOTA:'Le montant dépasse le reste à payer.',
 ORACLE:'Saisis une valeur entière et une échéance dans les 24 heures.',
 ESCROW:'Choisis un bénéficiaire et un arbitre distincts.',ESCROW_AUTH:'Ton rôle ou la date limite ne permet pas ce règlement.',
 POLL_QUESTION:'Vérifie la question.',POLL_PROPOSER:'Il faut au moins 1 KIWI en staking pour ouvrir une consultation.',
 POLL_WINDOW:'La durée doit être comprise entre 1 minute et 30 jours.',POLL_ACTIVE:'Une consultation est déjà en cours.',
 POLL_INELIGIBLE:'Ton compte ne disposait pas de staking à l’ouverture.',POLL_VOTED:'Ton vote est déjà enregistré.',POLL_EXPIRED:'Le vote est terminé.',
 PLEDGE:'Vérifie le montant restant et la date de clôture.',SPONSOR:'Vérifie le budget et le plafond par opération.',
 STALE_PROPOSAL:'Cette proposition a expiré ou a déjà été traitée.',NOTE_BUSY:'Un paiement utilise déjà ce billet.',
 SAP_LIMIT:'La capacité disponible des gardiens est insuffisante.',

 REQUEST:'Demande de paiement invalide. Vérifie le lien et la référence.',
 REQUEST_EXPIRED:'La demande a expiré. Demande un nouveau lien.',
 MEMO:'Mémo public trop long ou invalide. Limite de 128 octets.',
 V2:'Le nœud ne propose pas cette opération. Vérifie le réseau sélectionné.',
 FEE_LIMIT:'Les frais dépassent le montant accepté.',
 SCHEDULE:'Vérifie les échéances et l’état du programme.',
 SCHEDULE_TIME:'Choisis une date future.',
 BUNDLE:'Choisis entre 2 et 32 destinataires.',
 DUPLICATE_RECIPIENT:'Cette adresse figure déjà dans la liste.',
 SYNCING:'Actualisation en cours. Réessaie dans un instant.',
 SWAP:'Vérifie les deux actifs, le bénéficiaire et la validité de l’offre.',NO_SWAP_ASSET:'Ouvre la fiche d’un actif transférable pour proposer un échange.',
 OBJECT:'Identifiant introuvable pour cette opération.',
 REFUND:'Vérifie la transaction d’origine, le montant et le compte.',
 ASSET_AMOUNT:'Quantité, décimales ou plafond incorrect.',
 ASSET_FUNDS:'La quantité dépasse le solde de cet actif.',
 NON_TRANSFERABLE:'Actif indisponible ou non transférable.',
 SYMBOL:'Utilise 2 à 10 lettres ou chiffres. KIWI et WEE sont réservés.',
 VAULT_POLICY:'Cette trésorerie exige deux signataires distincts et un plafond positif.',
 VAULT_LIMIT:'Le montant dépasse le solde de la trésorerie ou sa limite quotidienne.',
 VAULT_AUTH:'Ce compte ne peut pas effectuer cette étape. Vérifie les approbations.',
 VAULT_PAYMENT:'La proposition de paiement est invalide ou déjà clôturée.',
 MODULE:'Seuls les modules de partage égal entre deux adresses sont pris en charge.',
 SPEND_LIMIT:'Vérifie le montant et les bénéficiaires. Tu ne peux pas être bénéficiaire.',
 NOT_DUE:'Aucune échéance à encaisser pour le moment.',
 CLOCK_DUE:'Encaisse d’abord les échéances dues.',
 CLOSED:'Cette opération est déjà clôturée.',
 STAKE_LIMIT:'Plus de place pour une nouvelle position cette saison.',STAKE_BOUNDS:'Le montant dépasse la caution disponible.',STAKE_RESERVED:'Une partie de la caution garantit un paiement Sap.',
 VALIDATOR_STAKE:'Ce retrait entamerait la caution minimale du validateur.',
 ORDER:'Ordre PIP invalide ou déjà traité.',UNKNOWN_OBJECT:'Ordre introuvable sur ce réseau.',
 DUPLICATE_VOTE:'Ce compte a déjà voté.',EXPIRED:'Cet ordre a expiré.',NOT_GUARDIAN:'Ce compte ne fait pas partie des gardiens.',
 PIP_FINAL:'Cet ordre est déjà traité.',
 SEED_TAKEN:'Ce nom est déjà pris.',SEED_PRICE:'Tarif inattendu. Opération interrompue.',
 SEED_INVALID:'Nom .kiwi invalide.',SEED_RESERVED:'Nom réservé.',SEED_OWNER:'Cette Seed appartient à un autre compte.',
 SEED_PRIMARY:'Cette Seed est déjà le nom principal.',SEED_LIMIT:'Limite de 32 Seeds atteinte.',
 SEED_MISSING:'Ce nom .kiwi ne correspond à aucun compte.',SEED_CHANGED:'Le propriétaire de la Seed a changé. Vérifie le destinataire.',
 PASSWORD:'Choisis un mot de passe de 12 à 256 caractères.',NAME:'Choisis un nom de 1 à 40 caractères.',LIMIT:'Limite de 32 comptes atteinte.',
 LOCKED:'Déverrouille le portefeuille.',EXISTS:'Un portefeuille existe déjà sur cet appareil.',EMPTY:'Aucun portefeuille sur cet appareil.',
 DECRYPT:'Mot de passe incorrect ou fichier modifié.',BACKUP:'Sauvegarde illisible ou non compatible.',CONFLICT:'Le portefeuille a changé dans un autre onglet. Déverrouille-le à nouveau.',
 ACCOUNT:'Compte introuvable.',TRANSACTION:'Transaction invalide.',STORAGE:'Stockage local indisponible. Autorise les données du site.',
 UNSUPPORTED:'Ce navigateur ne prend pas en charge Ed25519. Utilise une version récente de Safari ou de Chrome.',
 ADDRESS:'Adresse Kiwi invalide.',RECIPIENT:'Choisis une autre adresse Kiwi.',FUNDS:'Solde insuffisant pour le montant et les frais.',
 AMOUNT:'Saisis un montant positif avec six décimales au maximum.',CHAIN:'Réseau inattendu. Envoi interrompu.',
 INVALID_RESPONSE:'Réponse du nœud invalide.',STALE_NONCE:'Solde modifié. Actualise le compte avant de recommencer.',HEAD_CHANGED:'Bloc modifié. Vérifie ton activité.',
 NETWORK:'Nœud indisponible. Vérifie ta connexion.',TIMEOUT:'Délai dépassé. Vérifie ton activité.',STALE_VERSION:'Les frais ont changé. Vérifie à nouveau le montant.',
 OVERFLOW:'Le solde dépasserait le plafond du compte.',
 FUND_BUDGET:'Les crédits initiaux ont tous été attribués.',
 RATE_LIMIT:'Limite de demandes atteinte. Réessaie plus tard.',ALREADY_FUNDED:'Ce compte a déjà reçu ses jetons.',MATCH:'Les deux mots de passe diffèrent.',
 SELECT:'Sélectionne le fichier JSON de sauvegarde.',CLIP:'Copie indisponible. Sélectionne le texte pour le copier.',OFFLINE:'Hors ligne. Vérifie ta connexion.',
 NotAllowedError:'Accès à la caméra refusé. Colle une adresse à la place.', NotSupportedError:'Lecture QR indisponible sur cet appareil. Colle une adresse à la place.'
}
const reason=e=>msg[e.code]||msg[e.message]||msg[e.name]||'Opération impossible. Réessaie ou change de navigateur.'
function pop(text){
 clearTimeout(timer)
 const box=modal.open?modal.querySelector('.notice'):toast
 if(!box)return
 box.textContent=text;box.classList.add('visible')
 timer=setTimeout(()=>{box.classList.remove('visible');box.textContent=''},2600)
}
function warn(text){
 const target=(modal.open?modal:app).querySelector('.error')
 if(target)target.textContent=text
 else pop(text)
}
function leaveOperation(){
 clearTimeout(positionTimer);logSequence++;operationSheet='';openPosition=null
}
function close(){
 leaveOperation()
 openAsset='';assetScroll=0;freshReceipt=''
 camera?.abort();camera=null
 modal.close();modal.replaceChildren()
 document.body.classList.remove('sheet-open')
 if(pendingChange){
  const {address,before}=pendingChange
  pendingChange=null
  if(active===address)flashBalance(before,state?.account.balanceWEE)
 }
}
function sheet(title,body,back=''){
 leaveOperation()
 openAsset='';freshReceipt=''
 camera?.abort();camera=null
 modal.innerHTML=`<div class="grip"></div><div class="sheet-head">${back?iconButton(back,'arrow-left','Retour'):'<span></span>'}<h2 id="modal-heading">${title}</h2>${iconButton('close','x','Fermer')}</div><div class="sheet-body">${body}${alertSlot}</div><div class="notice" role="status"></div>`
 if(!modal.open)modal.showModal()
 else modal.querySelector('.sheet-head button').focus({preventScroll:true})
 document.body.classList.add('sheet-open')
 updateLabels()
 modal.scrollTop=0
}
function preferredAccount(){
 const list=vault.list()
 const hint=seedRequest?.account
 return list.find(item=>item.address===hint)?.address||active||list[0].address
}
function finishSeed(result,tx){
 if(!seedRequest)return
 const url=seedReturn(seedRequest,result,active,tx)
 seedRequest=null
 lock()
 location.replace(url)
}
function clearPaymentLink(){
 requestLink=''
 if(location.hash.startsWith('#pay?'))window.history.replaceState(null,'',location.pathname)
}
function handleSeedLink(){
 if(self!==top||busy||review||unknown||modal.open)return
 requestLink=location.hash.startsWith('#pay?')?location.hash:''
 incomingPosition=parsePositionLink(location.hash)
 const incoming=parseSeedRequest(location.hash)
 if(seedRequest&&incoming)return
 seedRequest=incoming
 if(active){
  if(seedRequest)setActive(preferredAccount())
  else draw()
 }else if(view==='welcome'||view==='unlock')welcome(view)
}
const seedTitles={
 connect:'Connexion à Kiwi Seeds',seedClaim:'Acheter une Seed',seedPrimary:'Seed principale',seedTransfer:'Transférer une Seed'
}
const seedButtons={seedClaim:'Signer et acheter',seedPrimary:'Signer et définir',seedTransfer:'Signer et transférer'}
function seedPage(status,notice,faucet){
 const {op,name,recipient,origin}=seedRequest
 const connect=op==='connect',fee=seedFee+(op==='seedClaim'?seedPrice:0)
 const short=state&&state.account.balanceWEE<fee
 const blocked=!state||loading||error||unknown||short
 const summary=connect?'Kiwi Seeds recevra uniquement l’adresse publique du compte sélectionné.':
  op==='seedClaim'?'Le réseau retire le prix d’achat de la circulation. Ta première Seed achetée devient ton nom principal.':
  op==='seedPrimary'?'Ce nom identifiera le compte sur KiwiScan.':
  'Le destinataire obtiendra la propriété de cette Seed. Le transfert est définitif.'
 const action=connect?btn('seed-connect','Partager mon adresse'):
  btn('seed-review',loading?'Lecture du registre…':'Vérifier la demande','primary',blocked?'disabled':'')
 const cost=connect?'':`<div class="pairs">
  ${op==='seedClaim'?dRow('Prix',kiwi(seedPrice)+' KIWI'):''}
  ${dRow('Frais',fmt(seedFee)+' WEE')}
  ${dRow('Débit total',kiwi(fee)+' KIWI')}
  ${state?dRow('Disponible',value(state.account.balanceWEE)):''}</div>`
 app.innerHTML=`<div class="wallet seed-page">
   <header>${brand}<div>${badge}${iconButton('lock','lock-keyhole','Verrouiller')}</div></header>
   <section class="seed-intent">
   <div class="centered"><img class="token" src="kiwi.webp" alt="">
    <small>${origin.slice(8)}</small><h1>${seedTitles[op]}</h1>
    ${name?'<h3>'+esc(name)+'.kiwi</h3>':''}</div>
   <div class="list">${btn('accounts',avatar(active)+'<span>'+nameTag(active)+'<small>Changer de compte</small></span>'+ico('chevron-down',18),'row')}
   <code>${active}</code></div>
   ${recipient?'<div class="pairs"><small>Destinataire</small><code>'+recipient+'</code></div>':''}
   <p>${summary}</p>${cost}
   ${connect?'':status+notice}
   ${short&&!connect?(faucet||'<p class="error">Solde insuffisant pour cette opération.</p>'):''}
   ${alertSlot}
   ${action}${btn('seed-cancel','Annuler et revenir à Seeds','text-button wide')}
   </section></div>`
}
async function reviewSeed(alive){
 if(!seedRequest||!state||loading||error||unknown)throw Error('NETWORK')
 const {name,op,recipient}=seedRequest
 const registry=await lookupSeed(name,controller.signal)
 if(!alive())return
 const body=prepareSeed(seedRequest,state.account,registry)
 if(registry&&registry.head!==state.head)throw Error('HEAD_CHANGED')
 review={actor:active,body,head:state.head,height:state.height,fee:seedFee,bonus:0}
 const label=op==='seedTransfer'?'Cession définitive du nom':op==='seedPrimary'?'Nouveau nom principal':'Achat de la Seed'
 sheet(seedTitles[op],`<div class="centered">${badge}<h3>${esc(name)}.kiwi</h3><p>${label}</p></div>
  <div class="pairs">${dRow('Compte',nameTag(active))}<code>${active}</code>
   ${recipient?'<small>Destinataire</small><code>'+recipient+'</code>':''}</div>
  <div class="pairs">
    ${body.priceWEE?dRow('Prix de la Seed',kiwi(body.priceWEE)+' KIWI'):''}
    ${dRow('Frais',fmt(seedFee)+' WEE')}
    ${dRow('Débit total',kiwi((body.priceWEE||0)+seedFee)+' KIWI')}
  </div>${btn('sign',ico('check',22)+seedButtons[op])}${btn('cancel','Annuler','text-button wide')}`)
}
function welcome(mode='welcome'){
 clearWelcomeSeason()
 view=mode
 const unlocking=mode==='unlock',first=mode==='welcome',restore=mode==='restore'
 const title=first?'Kiwi Wallet':unlocking?'Bon retour':restore?'Restaurer le wallet':'Créer mon wallet'
 const intro=first?'Crée ton compte pour envoyer et recevoir des KIWI de test.':unlocking?'Déverrouille tes comptes sur cet appareil.':restore?'Utilise ton fichier de sauvegarde chiffré et son mot de passe.':'Ton mot de passe protège tes clés sur cet appareil. Garde-le précieusement.'
 const controls=first?`<div class="buttons">${btn('create','Créer un portefeuille'+ico('arrow-right',20))}${btn('restore','Restaurer un portefeuille','secondary')}</div>`:
  `<form id="${mode}">${mode==='create'?named('Compte 1'):restore?field('Sauvegarde Kiwi','<input required type="file" name="backup" accept=".json,application/json">'):''}
  ${secret('Mot de passe','password',mode==='create'?'new-password':'current-password')}
  ${mode==='create'?secret('Confirmer le mot de passe','again','new-password'):''}
  ${primary(unlocking?'Déverrouiller':restore?'Restaurer':'Créer le portefeuille',unlocking?'lock-keyhole-open':'arrow-right')}</form>`
 app.innerHTML=`<div class="intro ${first?'first':unlocking?'unlock':'form-mode'}">
  <header>${first||unlocking?brand:iconButton('welcome','arrow-left','Retour')}<div>${badge}${!standalone()?iconButton('install','smartphone','Installer sur l’écran d’accueil'):''}</div></header>
  <div class="intro-main">${first&&!seedRequest?`<div class="intro-art">${mark}<span id="welcome-season"></span></div>`:mark}<div class="intro-copy">
   ${seedRequest?'<div class="seed-notice">'+ico('badge-check',18)+' Kiwi Seeds</div>':''}
   <h1>${title}</h1><p class="intro-text">${intro}</p>${controls}${alertSlot}
   ${seedRequest?btn('seed-cancel','Revenir à Seeds','text-button wide'):''}
   ${!standalone()&&first?btn('install',ico('arrow-down-to-line',17)+'Installer l’application','text-button install-link'):''}
  </div></div></div>`
 if(first)void loadWelcomeSeason()
}
async function start(){
 try{
  if(self!==top)throw Error('FRAME')
  const exists=await vault.exists()
  // An existing vault stays accessible on the origin that created it.
  if(oldSite&&!exists)return location.replace(walletSite+(seedRequest||requestLink||incomingPosition?location.hash:''))
  welcome(exists?'unlock':'welcome')
 }catch(e){app.innerHTML=`<div class="boot">${brand}<p>${self!==top?'Ouvre Kiwi Wallet dans son propre onglet.':esc(reason(e))}</p>${btn('retry','Réessayer','secondary')}</div>`}
}
function lock(){
 testState=null;checkTestNonce=null;syncRequired=false;selectedTab='all'
 live?.stop();pendingChange=null
 ++operation;++generation
 resetLabels();vault.lock();close()
 controller?.abort();clearTimeout(lockTimer)
 active='';history=[];hasMore=false;balances.clear();state=null;busy=false;review=null;error='';unknown=null
 draft={to:'',amount:''};deadline=0;tab='home'
 welcome('unlock')
}
function touch(){
 if(!active)return
 if(deadline&&Date.now()>=deadline)return lock()
 deadline=Date.now()+300000
 clearTimeout(lockTimer)
 lockTimer=setTimeout(lock,300000)
}
function setActive(address){
 clearWelcomeSeason()
 if(!vault.list().some(a=>a.address===address))return lock()
 testState=null;checkTestNonce=null;syncRequired=false;selectedTab='all'
 live?.stop();pendingChange=null
 resetLabels();close();controller?.abort();active=address;state=null;history=[];hasMore=false;balances.clear();tab='home';unknown=null
 review=null;error='';draft={to:'',amount:''};view='wallet';touch();load()
}
const portfolioView=()=>portfolioUI({state,actor:active,hidden,btn,esc,ico,compact,link,party,nameTag,dRow,fmt,value,date:payUI().date,copyBox})
const nav=()=>`<nav>${[['home','wallet','Portefeuille'],['activity','clock-3','Activité'],['prefs','settings','Réglages']].map(([key,i,title])=>btn(key,ico(i,23)+title,'tab '+(tab===key?'on':''),tab===key?'aria-current="page"':'')).join('')}</nav>`
function draw(){
 if(!active)return
 const name=nameTag(active)
 const bal=state?.account.balanceWEE
 const display=hidden?'•••••':bal==null?'…':kiwi(bal)
 const head=`<div class="top">${btn('accounts',avatar(active)+`<span class="account-name">${name}</span>`+ico('chevron-down',18),'account-trigger')}<div>${badge}${iconButton('lock','lock-keyhole','Verrouiller')}</div></div>`
 const status=error?`<div class="status warning" role="alert">${ico('circle-alert',17)}<span>${esc(error)}</span>${btn('refresh','Actualiser','text-button')}</div>`:''
 const notice=unknown?`<div class="status warning">${ico('circle-alert')}<span>Envoi incertain. Vérifie l’activité avant toute nouvelle signature.</span>${btn(unknown.checked?'release':'refresh',unknown.checked?'Examiner':'Vérifier','text-button')}</div>`:''
 const action=(a,i,title,disabled=false)=>btn(a,`<span>${ico(i,25)}</span>${title}`,'round-action',disabled?'disabled':'')
 const tools=`<div class="actions">
  ${action('send','arrow-up-right','Envoyer',!state||loading||!!error||!!unknown)}
  ${action('receive','arrow-down-left','Recevoir')}
  ${action('scan','scan-line','Scanner',!state||loading||!!error||!!unknown)}
  ${action('refresh','refresh-cw',loading?'Lecture…':'Actualiser',loading)}
 </div>`
 const faucet=state&&!state.account.funded&&state.grantAvailable!==false?`<section class="faucet">${faucetArtwork}<div><strong>100 KIWI</strong><small>Une fois par adresse</small></div>${btn('fund','Créditer','tiny',error||loading||unknown?'disabled':'')}</section>`:''
 if(seedRequest){seedPage(status,notice,faucet);updateLabels();return}
 const asset=`<div class="heading"><h2>Actifs</h2>${state?link('block/'+state.height,'Bloc #'+fmt(state.height),'text-link current-height'):''}</div>
  <section class="list">${btn('asset',`<img class="token" src="kiwi.webp" alt=""><span>Kiwi<small>KIWI</small></span><b>${display}</b>`+ico('chevron-right',17),'row asset-link','aria-haspopup="dialog"')}
  ${btn('stake',`${illustration('stake')}<span>Staking<small>${state?.stake?.amount?'Caution et gains Sap':'Déposer des KIWI'}</small></span><b>${hidden?'•••':state?kiwi(state.stake?.amount??0):'…'}</b>`+ico('chevron-right',17),'row asset-link','aria-haspopup="dialog"')}</section>`
 let content
 if(tab==='home'){
  const long=display.length>10?'long':''
  content=`<div class="balance"><div>Solde disponible ${iconButton('hide',hidden?'eye-off':'eye',hidden?'Afficher le solde':'Masquer le solde')}</div>
    <h1 class="${long}" aria-live="polite" aria-atomic="true">${display}<small>KIWI</small></h1>
    <div class="account-tools">${btn('copy',compact(active)+ico('copy',14),'copy-pill','aria-label="Copier mon adresse complète" title="Copier mon adresse complète"')}<span id="wallet-season">${error?'':seasonLink(state?.season)}</span></div></div>${tools}${requestLink?requestBanner():''}${incomingPosition?incomingBanner():''}${faucet}${asset}${state?.v2?assetList():''}
    <div class="heading"><h2>Activité récente</h2>${btn('activity','Tout voir','text-button')}</div>${activity(history.slice(0,3))}`
 }else if(tab==='activity'){
  content=`<div class="heading"><h1>Activité</h1>${iconButton('refresh','refresh-cw','Actualiser')}</div>${state?.v2?activityTabs():''}${selectedTab==='tracked'&&state?.v2?portfolioView().overview('all'):activity(history)}
   ${selectedTab!=='tracked'&&hasMore?btn('more',loading?'Lecture…':'Voir plus','secondary',loading?'disabled':''):''}`
 }else{
  content=`<h1>Réglages</h1><div class="list">
    ${sheetAction('accounts','users-round','Mes comptes',vault.list().length+' / 32')}
    ${sheetAction('rename','pencil-line','Modifier le nom local')}
    ${sheetAction('keys','key-round','Adresse et clé publique','Ed25519')}
    ${sheetAction('backup','shield-check','Sauvegarde chiffrée','Tous les comptes')}
   </div><div class="list">
    ${!standalone()?sheetAction('install','smartphone','Installer sur l’écran d’accueil'):''}
    ${link('node',ico('radio')+'<span>Réseau '+networkLabel+'<small>scan.kiwinetwork.org</small></span>')}
    ${link('address/'+active,ico('external-link')+'<span>Ouvrir dans KiwiScan</span>')}
    ${sheetAction('lock','lock-keyhole','Verrouiller','Automatique après 5 min d’inactivité')}
   </div>`
 }
 app.innerHTML=`<div class="wallet">${head}<div class="wallet-body">${status}${notice}${content}</div>${nav()}</div>`
 updateLabels()
}
let live,focusLost=false,pendingChange
function foreground(){
 return !!active&&!focusLost&&!document.hidden&&navigator.onLine!==false&&
  (typeof document.hasFocus!=='function'||document.hasFocus())&&Date.now()<deadline
}
function canRead(){
 return !loading&&!busy&&!review&&!unknown&&!camera
}
function resumeLive(){
 if(active&&Date.now()>=deadline){lock();return}
 live.resume()
}
function repaintHead(){
 for(const link of document.querySelectorAll('.current-height')){
  link.href=scanSite+'block/'+state.height
  const label=link.firstChild
  if(label)label.textContent=(link.closest('dialog')?'#':'Bloc #')+fmt(state.height)
 }
}
function flashBalance(before,after){
 if(hidden||!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||before===after||document.hidden)return
 const direction=after>before?'up':'down'
 const targets=[...document.querySelectorAll('.balance h1,[data-go="asset"] > b')]
 if(openAsset==='asset'&&modal.open)targets.push(modal.querySelector('.detail-hero h3'))
 for(const el of targets){
  if(!el)continue
  clearTimeout(el.changeTimer)
  el.dataset.balanceChange=direction
  el.changeTimer=setTimeout(()=>{delete el.dataset.balanceChange},1080)
 }
}
// Keep the scroll anchor and keyboard focus when a transfer arrives in a long list.
function keepPosition(root,paint){
 const current=document.activeElement
 const item=current&&root.contains(current)?current.dataset:null
 const anchor=Array.from(root.querySelectorAll('[data-id]')).find(el=>el.getBoundingClientRect().top>=0)
 const top=anchor?.getBoundingClientRect().top
 paint()
 if(item?.go){
  const next=Array.from(root.querySelectorAll('[data-go]')).find(el=>el.dataset.go===item.go&&el.dataset.id===item.id)
  if(next&&next!==current)next.focus({preventScroll:true})
 }
 if(anchor&&(root===modal?modal.scrollTop:window.scrollY)>0){
  const match=Array.from(root.querySelectorAll('[data-id]')).find(el=>el.dataset.id===anchor.dataset.id)
  if(match){
   const offset=match.getBoundingClientRect().top-top
   if(root===modal)modal.scrollTop+=offset
   else window.scrollBy(0,offset)
  }
 }
}
function paintLive(before,changed){
 if(changed){
  keepPosition(app,draw)
  if(modal.open&&openAsset)keepPosition(modal,()=>assetDetail(openAsset,modal.scrollTop,true))
 }else repaintHead()
 // Only update the quote in the draft. Never replace a form, QR, signed
 // receipt, or confirmation dialog in response to a background read.
 const form=document.querySelector('#send')
 if(form){
  const fields=form.querySelectorAll('.pairs b')
  fields[0].textContent=kiwi(state.account.balanceWEE)+' KIWI'
  fields[1].textContent=fmt(state.transfer.feeWEE)+' WEE'
  const max=form.querySelector('[data-go="max"]')
  if(max)max.disabled=state.account.balanceWEE<=state.transfer.feeWEE
 }
 // Resolve visible names afresh without flashing local defaults between reads.
 labelRequest?.abort()
 labelRequest=null
 seenNames.clear()
 updateLabels()
 flashBalance(before,state.account.balanceWEE)
}
function flashPositions(previous,next){
 if(!previous||next.portfolio?.unavailable||document.hidden)return
 const amounts=s=>new Map((s.portfolio?.items||[]).map(r=>[r.ref,r.balanceWEE??r.balance]))
 const earlier=amounts(previous),current=amounts(next)
 function tint(el,old,n){
  if(!el||!Number.isSafeInteger(old)||!Number.isSafeInteger(n)||old===n)return
  clearTimeout(el.changeTimer)
  el.dataset.balanceChange=n>old?'up':'down'
  el.changeTimer=setTimeout(()=>{delete el.dataset.balanceChange},1080)
 }
 for(const button of document.querySelectorAll('button[data-ref]')){
  const id=button.dataset.ref
  if(current.has(id))tint(button.querySelector('b'),earlier.get(id),current.get(id))
 }
 if(openPosition)tint(modal.querySelector('.pos-hero h3'),earlier.get(openPosition.ref),current.get(openPosition.ref))
 const from=previous.stake?.amount??0,to=next.stake?.amount??0
 for(const el of document.querySelectorAll('[data-go="stake"].asset-link>b'))tint(el,from,to)
 if(openAsset==='stake')tint(modal.querySelector('.detail-hero h3'),from,to)
}
function retainPortfolio(next,previous){
 if(!next.portfolio?.unavailable){retryPortfolioAt=0;return}
 retryPortfolioAt=Date.now()+5000
 if(previous&&previous.account.address===next.account.address&&previous.portfolio){
  next.portfolio={...previous.portfolio,unavailable:true}
 }
}
async function readLive(signal){
 const a=active,seq=generation,previous=state
 const valid=()=>!signal.aborted&&foreground()&&canRead()&&seq===generation&&active===a&&previous===state
 if(operationSheet==='test'&&testState){
  const current=testState,tip=await latestHead(signal,true)
  if(!valid()||current!==testState||operationSheet!=='test')return
  if(current.head!==tip.head||current.height!==tip.height){
   const next=await readTestStake(a,signal)
   if(!valid()||current!==testState||operationSheet!=='test')return
   if(next.height<Math.max(tip.height,current.height)||(next.height===tip.height&&next.head!==tip.head))throw Error('HEAD_CHANGED')
   testState=next
   if(checkTestNonce!=null&&next.account.nonce>checkTestNonce)checkTestNonce=null
   const pos=modal.scrollTop,expanded=modal.querySelector('.stake-detail')?.open
   renderTestStake()
   if(expanded)modal.querySelector('.stake-detail').open=true
   modal.scrollTop=pos
  }
  return
 }
 const tip=await latestHead(signal)
 if(!valid())return
 if(openPosition?.stale&&previous&&!error&&tip.head===previous.head){await refreshOperations(previous,signal,true);return}
 if(previous&&!error&&!syncRequired&&(!previous.portfolio?.unavailable||Date.now()<retryPortfolioAt)&&tip.head===previous.head&&tip.height===previous.height){
  // A deadline or scheduled payment can become due without a new block.
  if(previous.portfolio?.items.length&&tab!=='prefs'&&(tab==='home'||selectedTab==='tracked')){
   const now=Date.now()
   if(previous.portfolio.items.some(r=>positionInfo(r,a,now).status!==positionInfo(r,a,lastTimedPaint).status)){
    keepPosition(app,draw)
   }
   lastTimedPaint=now
  }
  return
 }
 const next=await snapshot(a,{signal,withAssets:true,withBalances:true,withPortfolio:true,depth:previous?.portfolio?.depth||1})
 if(!valid())return
 // A delayed replica must never roll a newer account or receipt back.
 if(next.height<tip.height||next.height<(previous?.height??0)||
    (next.height===tip.height&&next.head!==tip.head)||
    (next.height===previous?.height&&next.head!==previous.head))throw Error('HEAD_CHANGED')
 retainPortfolio(next,previous)
 const before=previous?.account.balanceWEE
 const changed=!previous||!!error||syncRequired||previous.objective!==next.objective||
  JSON.stringify(previous.portfolio)!==JSON.stringify(next.portfolio)||before!==next.account.balanceWEE||
  previous.v2!==next.v2||JSON.stringify(previous.assets)!==JSON.stringify(next.assets)||
  previous.season?.number!==next.season?.number||
  previous.account.nonce!==next.account.nonce||previous.account.funded!==next.account.funded||previous.grantAvailable!==next.grantAvailable||
  previous.staking?.withdrawableWEE!==next.staking?.withdrawableWEE||previous.reservedWEE!==next.reservedWEE||previous.stake?.amount!==next.stake?.amount||
  JSON.stringify(previous.staking)!==JSON.stringify(next.staking)||history[0]?.hash!==next.blocks[0]?.hash
 const remaining=next.totals?next.totals.transactions>next.blocks.length:next.blocks.length===25
 const merged=mergePage(next.blocks,history,remaining)
 if(merged===next.blocks)balances.clear()
 for(const row of next.balances||[])balances.set(row.height,row.balanceWEE)
 history=merged
 hasMore=!!history.length&&(next.totals?history.length<next.totals.transactions:remaining&&history.at(-1).height>1)
 state=next
 syncRequired=false
 error=''
 paintLive(before,changed)
 if(modal.open)await refreshOperations(next,signal,changed)
 if(validAccount()&&!hidden&&changed)flashPositions(previous,next)
 function validAccount(){return active===a&&state===next&&!signal.aborted}
}
function liveFailure(e,count){
 if(count<3||error||!foreground()||!canRead())return
 if(operationSheet==='test'){warn(reason(e));return}
 error=reason(e)
 keepPosition(app,draw)
 if(modal.open&&openAsset)keepPosition(modal,()=>assetDetail(openAsset,modal.scrollTop,true))
}
async function load(more=false){
 if(!active)return
 live?.stop()
 const seq=++generation,a=active,before=state?.account.balanceWEE
 if(!more&&state){resetLabels();paintLabels()}
 controller?.abort();controller=new AbortController()
 loading=true;error='';draw()
 try{
  const result=await snapshot(a,{signal:controller.signal,withAssets:true,withBalances:true,withPortfolio:true,depth:state?.portfolio?.depth||1,before:more?history.at(-1)?.height:undefined})
  if(generation!==seq||active!==a)return
  if(state&&(result.height<state.height||result.height===state.height&&result.head!==state.head))throw Error('HEAD_CHANGED')
  if(more&&state&&state.head!==result.head){
    pop('De nouveaux blocs sont arrivés. Liste actualisée.')
    return load()
  }
  if(!more)balances.clear()
  for(const row of result.balances||[])balances.set(row.height,row.balanceWEE)
  retainPortfolio(result,state)
  state=result;syncRequired=false
  history=more?[...history,...state.blocks]:state.blocks
  hasMore=state.totals?history.length<state.totals.transactions&&!!state.blocks.length:state.blocks.length===25&&history.at(-1).height>1
  if(unknown){if(state.account.nonce>unknown.nonce)unknown=null;else unknown.checked=true}
 }catch(e){
  if(e.name!=='AbortError'&&generation===seq)error=reason(e)
 }finally{
  if(generation===seq){
   loading=false;draw()
   live?.resume(1000)
   if(modal.open&&openAsset)assetDetail(openAsset,modal.scrollTop)
   if(modal.open&&freshReceipt){
    const found=history.find(b=>b.event.id===freshReceipt)
    if(found)receipt(found,'',modal.scrollTop)
   }
   if(!error&&modal.open)void refreshOperations(state,controller.signal,true)
   if(!error&&!more)flashBalance(before,state?.account.balanceWEE)
  }
 }
}
const value=(n,unit='KIWI')=>hidden?'••••':n==null?'…':(unit==='KIWI'?kiwi(n):fmt(n))+' '+unit
function signed(n,unit=false){
 if(hidden)return '••••'
 if(n==null)return 'Détails'
 return (n>0?'+':n<0?'−':'')+kiwi(Math.abs(n))+(unit?' KIWI':'')
}
function accountMovement(block,index=history.findIndex(b=>b.height===block.height)){
 // The history list contains only this account's touches, newest first.
 // Adjacent balances from the same page give its settled net change even
 // when the harvest transaction also pays a fee, refund and another bonus.
 const after=balances.get(block.height)
 const prev=history[index+1]
 const before=prev?balances.get(prev.height):state?.totals?.transactions===history.length?0:undefined
 const booked=index>=0&&Number.isSafeInteger(after)&&Number.isSafeInteger(before)?after-before:undefined
 const e=block.event
 const asset=['assetMint','assetBurn'].includes(e.kind)&&state?.portfolio?.items.find(i=>i.ref===e.ref&&i.object.type==='asset')?.object
 return transactionInfo(asset?{...block,event:{...e,symbol:asset.symbol,decimals:asset.decimals}}:block,active,booked)
}
function activity(blocks,empty='Aucune transaction'){
 if(!blocks.length)return `<div class="empty">${ico('clock-3',22)} ${loading?'Lecture du registre…':error?'Historique indisponible':empty}</div>`
 return `<section class="list">${blocks.map((b,i)=>{
   const e=b.event,info=accountMovement(b,history[i]===b?i:undefined),credit=info.token?info.token.sign===1:info.direction==='in'
   const quantity=info.token&&!hidden?(credit?'+':'−')+info.token.amountText:signed(info.net)
   const sub=b.timestamp?new Date(b.timestamp).toLocaleDateString('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):'Confirmée'
   const peer=info.from===active?info.to:info.to===active?info.from:null
   const other=peer&&peer!==active?peer:null
   const line=other?nameTag(other,compact(other),'event-name'):''
   return btn('receipt',`${illustration(info.onlyStake?'stake':e.kind)}
   <span>${esc(info.title)}${line}<small>${info.onlyHarvest&&seasonLink(e.season)?esc(e.season.label)+'</small><small>':e.kind.startsWith('seed')?esc(info.subtitle)+'</small><small>':''}${esc(sub)} <span class="event-height">#${b.height}</span></small></span>
   <b class="${credit&&!hidden?'positive':''}">${esc(quantity)}</b>${ico('chevron-right',16)}`,'row event-link',`data-id="${e.id}" aria-haspopup="dialog"`)
 }).join('')}</section>`
}
function balanceTrend(){
 if(hidden)return ''
 const recent=history.slice(0,25).reverse()
 const values=recent.map(b=>balances.get(b.height))
 if(values.length<2||values.some(v=>!Number.isSafeInteger(v)))return ''
 const bottom=Math.min(...values),top=Math.max(...values)
 const points=values.map((v,i)=>[+(8+304*i/(values.length-1)).toFixed(2),top===bottom?30:+(52-44*(v-bottom)/(top-bottom)).toFixed(2)])
 const line=points.map(([x,y],i)=>i?'H'+x+'V'+y:'M'+x+' '+y).join('')
 const label='Solde après chacune des '+values.length+' dernières opérations'
 return `<figure class="trend"><svg viewBox="0 0 320 62" role="img" aria-label="${label}">
  <defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#b3fc65" stop-opacity=".24"/><stop offset="1" stop-color="#b3fc65" stop-opacity="0"/></linearGradient></defs>
  <path d="${line}V62H8Z" fill="url(#fade)"/><path class="spark" d="${line}" pathLength="1" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
  <circle cx="312" cy="${points.at(-1)[1]}" r="6.8" fill="currentColor" opacity=".18"/><circle cx="312" cy="${points.at(-1)[1]}" r="3.3" fill="currentColor"/>
  </svg><figcaption>Solde sur les ${values.length} dernières opérations</figcaption></figure>`
}
function assetDetail(kind,scroll=0,refresh=false){
 const stake=kind==='stake',a=state?.account,t=state?.totals
 const total=state?.stake?.amount??0,held=state?.reservedWEE??0
 const moves=stake?history.filter(b=>(b.event.actor===active&&['bond','unbond','allow','pipVote','delegateRewards','roots'].includes(b.event.kind))||(Array.isArray(b.event.staking?.payments)&&b.event.staking.payments.some(x=>x?.address===active))):history
 const icon=stake?illustration('stake',true):'<img class="detail-coin" src="kiwi.webp" alt="">'
 const stats=stake?stakeFigures(state):
  (t?dRow('Entrées nettes',value(t.receivedWEE))+dRow('Sorties nettes',value(t.sentWEE))+dRow('Frais payés',value(t.feesWEE,'WEE')):'')+
  (total?dRow('En caution',value(total)):'')+(state?.deferredComputeWEE?dRow('Compute en attente',value(state.deferredComputeWEE,'WEE')):'')
 const title=stake?'Staking':'Kiwi'
 const actions=stake?stakeActions(state,false):`<div class="asset-actions">
  ${btn('send',ico('arrow-up-right',19)+'Envoyer','primary',!a||loading||error||unknown?'disabled':'')}
  ${btn('receive',ico('arrow-down-left',19)+'Recevoir','secondary')}</div>`
 const summary=`<div class="detail-hero">${icon}<h3>${value(stake?total:a?.balanceWEE)}</h3>
   <small>${stake?'Caution totale':'Solde disponible'}</small>${stake?'':balanceTrend()}</div>`
 const warn=error?`<div class="status warning">${ico('circle-alert',17)}<span>${esc(error)}</span>${btn('asset-retry','Actualiser','text-button')}</div>`:''
 const ends=stake&&Number.isSafeInteger(state?.season?.end)?dRow('Clôture','#'+fmt(state.season.end)):''
 const links=a?`<div class="pairs">${stats}${ends}${dRow('Dernier bloc',link('block/'+state.height,'#'+fmt(state.height),'text-link current-height'))}</div>`:''
 const count=!stake&&t?`<small>${fmt(t.transactions)} opération${t.transactions===1?'':'s'}</small>`:''
 const list=`<div class="asset-history"><div class="heading"><h2>${stake?'Activité de staking':'Activité'}</h2>${count}</div>
  ${activity(moves,hasMore?'Aucun mouvement sur cette page':'Aucun mouvement')}
  ${hasMore?btn('asset-more',loading?'Lecture…':'Voir plus','text-button wide',loading?'disabled':''):''}</div>`
 const content=(stake?stakeTabs(false):'')+summary+warn+actions+links+(stake?sapActions(state,false):'')+list+link((stake?'staking/':'address/')+active,'Voir dans KiwiScan','secondary')
 if(refresh){
  const expanded=modal.querySelector('.stake-detail')?.open
  modal.querySelector('.sheet-body').innerHTML=content+alertSlot
  if(expanded&&stake)modal.querySelector('.stake-detail').open=true
 }
 else sheet(title,content)
 openAsset=kind
 modal.scrollTop=scroll
}
function party(label,address){
 const title=nameTag(address,compact(address))
 return `<div class="party">${avatar(address,'mini')}<span><small>${label}</small><strong>${title}</strong></span>
  ${btn('copy',ico('copy',17),'icon-btn',`data-value="${esc(address)}" aria-label="Copier l’adresse de ${label}"`)}
  <code>${esc(address)}</code></div>`
}
// These are secondary actions on an existing receipt. A link to the
// resulting shared expense remains useful after the payment changes state.
function receiptActions(record,ref,actor){
 const r=record
 if(!refId(ref)||![r.from,r.to].includes(actor))return ''
 if(r.shared)return refId(r.shared)?btn('position','Voir la dépense partagée','secondary','data-ref="'+r.shared+'"'):''
 const available=r.amount-r.refunded
 let html=r.refunded?'<div class="pairs">'+dRow('Déjà remboursé',value(r.refunded))+
   (available?dRow('Reste remboursable',value(available)):dRow('État','Remboursé'))+'</div>':''
 if(available>0&&r.to===actor)html+=btn('refund','Rembourser','secondary','data-ref="'+ref+'"')
 if(!r.refunded&&r.amount>=2&&r.from===actor)html+=btn('review-direct','Partager la dépense','secondary','data-mode="shareReceipt" data-ref="'+ref+'"')
 return html
}
async function refreshPayment(s){
 const slot=modal.querySelector('[data-payment-ref]'),ref=slot?.dataset?.paymentRef
 if(!refId(ref)||!s||!controller)return
 const actor=active
 try{
  const record=await readObject(s,ref,'receipt',controller.signal)
  if(slot.isConnected&&state===s&&actor===active&&modal.open)slot.innerHTML=receiptActions(record,ref,actor)
 }catch(e){
  if(e.name!=='AbortError'&&slot.isConnected&&state===s&&active===actor&&modal.open){
   slot.innerHTML=btn('retry-payment','Actualiser le paiement','secondary')
  }
 }
}
function receipt(block,source='',scroll=0,fresh=false){
 const e=block.event,info=accountMovement(block)
 const {title,subtitle,amount,fee,net,reward,fields,from,to}=info
 const stamp=block.timestamp?new Date(block.timestamp).toLocaleString('fr-FR',{dateStyle:'long',timeStyle:'medium'}):''
 const nonce=block.tx?.body?.nonce
 const updated=fresh?state.account.balanceWEE:balances.get(e.height)
 const headline=info.token&&!hidden?(info.token.sign===1?'+':'−')+info.token.amountText:net==null?'KIWI':signed(net,true)
 const hero=`<div class="detail-hero">
   ${illustration(info.onlyStake?'stake':e.kind,true)}
   <div class="confirmed">${ico('circle-check',16)} Confirmée</div>
   <h3 class="${(info.token?info.token.sign>0:net>0)&&!hidden?'positive':''}">${esc(headline)}</h3>
   <small>${esc(subtitle)}${stamp?'<br>'+esc(stamp):''}</small></div>`
 const summary=net==null&&updated==null?'':`<div class="pairs">
   ${amount!=null?dRow(info.rows?.length>1?'Montant net hors frais':'Montant',value(amount)):''}
   ${fee!=null?dRow('Frais sur le disponible',value(fee,'WEE')):''}
   ${info.stakePaid?dRow('Versement de staking',value(info.stakePaid,'WEE')):''}
   ${reward?dRow('Prime Compute',value(reward,'WEE')):''}
   ${info.deferred?dRow('Prime différée',value(info.deferred,'WEE')):''}
   ${info.released?dRow('Compute débloqué',value(info.released,'WEE')):''}
   ${info.issuedWEE?dRow('Montant émis',value(info.issuedWEE)):''}
   ${info.budgetPay?dRow('Versé sur le budget',value(info.budgetPay)):''}
   ${info.harvest?.prize?dRow('Prime de saison',value(info.harvest.prize)):''}
   ${info.harvest?.refund?dRow('Remboursement',value(info.harvest.refund)):''}
   ${info.harvest?.deferred?dRow('Crédit différé',value(info.harvest.deferred)):''}
   ${net!=null?dRow('Variation nette',signed(net,true)):''}
   ${updated!=null?dRow('Solde après',value(updated)):''}
   </div>`
 const parties=`<div class="parties">${from?party('De',from):''}${to?party('Vers',to):''}${!info.onlyHarvest&&!info.onlyStake&&e.actor!==from&&e.actor!==to?party('Signataire',e.actor):''}</div>`
 const season=seasonLink(e.season,true)
 const more=`<div class="pairs">${dRow('Réseau',networkLabel)}
  ${season?dRow(e.season.harvest===true?'Récolte':'Saison',season):''}
  ${dRow('Bloc',link('block/'+e.height,'#'+fmt(e.height),'text-link'))}
  ${!info.onlyHarvest&&!info.onlyStake&&Number.isSafeInteger(nonce)?dRow('Nonce',fmt(nonce)):''}
  ${fields.map(([name,v])=>dRow(esc(name),hidden&&['Unités','Montant acquis','Unités indivisibles','Frais pris en charge','Prélevé sur la réserve'].includes(name)?'••••':esc(v))).join('')}</div>
  ${copyBox(e.id,'Identifiant de transaction')}
  ${link('tx/'+e.id,'Voir dans KiwiScan','secondary')}
  ${block.tx?.signature&&block.hash?btn('receipt-json',ico('download',17)+'Justificatif JSON','text-button wide','data-id="'+e.id+'"'):''}`
 let extra=''
 if(state?.v2){
  if(info.rows)extra=info.rows.map((r,i)=>'<div class="pairs">'+
    dRow((r.to===active?'Reçu de':'Envoyé à')+' ('+(i+1)+')',value(r.amount))+'<code>'+(r.to===active?r.from:r.to)+'</code></div>'+
    copyBox(r.ref,'Identifiant du paiement')+(r.to===active?btn('refund','Rembourser','secondary','data-ref="'+r.ref+'"'):'')).join('')
  const position=objectRef(e)
  if(position)extra=btn('position','Ouvrir la fiche','primary','data-ref="'+position+'"')+btn('share-position',ico('share-2',17)+'Partager la fiche','secondary','data-ref="'+position+'"')
  const eligible=(e.kind==='call'&&e.operation==='transfer'&&valid(e.recipient)&&[e.recipient,e.actor].includes(active))||
   (e.kind==='invoicePay'&&e.to===active)||(e.kind==='pay'&&[e.actor,e.to].includes(active))
  const paymentRef=e.kind==='pay'?e.ref:e.id
  if(eligible&&refId(paymentRef)&&e.height>=state.v2From)extra+='<div class="payment-actions" data-payment-ref="'+paymentRef+'"></div>'
  if(e.kind==='bundle'&&e.actor===active&&Array.isArray(e.results)&&e.results.length<=32&&e.results.every(r=>r?.kind==='pay'&&valid(r.to)&&Number.isSafeInteger(r.amount)))
   extra='<div class="pairs">'+e.results.map((r,i)=>dRow('Destinataire '+(i+1),value(r.amount))+'<code>'+r.to+'</code>').join('')+'</div>'
 }
 if(e.kind==='bundle'&&Array.isArray(e.results)){
  for(const p of e.results)if(p?.kind==='pay'&&p.to===active&&refId(p.ref)&&Number.isSafeInteger(p.amount)){
    extra+=btn('refund','Rembourser','secondary','data-ref="'+p.ref+'"')
  }
 }
 if(e.kind==='moduleRun'&&Array.isArray(e.payments)&&e.payments.length<=4&&e.payments.every(x=>valid(x?.to)&&Number.isSafeInteger(x?.amount)))extra+='<div class="pairs">'+e.payments.map((x,i)=>dRow('Part '+(i+1),value(x.amount))+'<code>'+x.to+'</code>').join('')+'</div>'
 const sharing=btn('share-tx',ico('share-2',18)+'Partager le reçu','secondary','data-ref="'+e.id+'"')
 sheet(esc(title),hero+extra+summary+parties+more+sharing,source)
 if(source)modal.querySelector('.sheet-head button').dataset.back='true'
 if(extra.includes('data-payment-ref')){operationSheet='payment';void refreshPayment(state)}
 if(fresh)freshReceipt=e.id
 modal.scrollTop=scroll
}

function accounts(){
 sheet('Mes comptes',`<div class="list">${vault.list().map(({address})=>btn('select',avatar(address)+`<span>${nameTag(address)}<small>${compact(address)}</small></span>${active===address?ico('check'):''}`,'row',`data-a="${address}"`)).join('')}</div>
  ${vault.list().length<32?btn('add',ico('plus')+'Créer une adresse'):''}${state?.v2&&!seedRequest?portfolioView().overview('accounts'):''}`)
 operationSheet='accounts'
}
function reveal(button,show){
 const el=button.previousElementSibling
 el.type=show?'text':'password'
 button.innerHTML=ico(show?'eye-off':'eye')
 button.title=show?'Masquer le mot de passe':'Afficher le mot de passe'
 button.setAttribute('aria-label',button.title)
}
async function copyPublic(item){
 const value=item.dataset.value||active,seq=generation
 try{
  await navigator.clipboard.writeText(value)
  if(seq===generation&&active&&item.isConnected)pop('Copié')
 }catch{
  if(seq!==generation||!active||!item.isConnected)return
  // The home pill contains only a short address. Never select that abbreviation.
  if(!modal.open)receive()
  const code=Array.from(modal.querySelectorAll('code')).find(el=>el.textContent===value)
  if(code){
   window.getSelection()?.selectAllChildren(code)
   pop('Texte sélectionné. Choisis Copier.')
  }else pop(msg.CLIP)
 }
}
function copyBox(value,title='Adresse'){
 return `<div class="public"><small>${title}</small><code>${value}</code>${btn('copy',ico('copy',18)+'Copier','text-button',`data-value="${value}"`)}</div>`
}
function payUI(){return nativeUI({btn,ico,dRow,esc,field,primary,kiwi,fmt,copyBox,networkLabel,sheetAction})}
function activityTabs(){
 const focused=selectedTab==='tracked'
 return '<div class="stake-tabs activity-tabs" role="group" aria-label="Activité">'+
  btn('all-activity','Transactions','stake-tab','aria-pressed="'+!focused+'"')+
  btn('positions','Opérations','stake-tab','aria-pressed="'+focused+'"')+'</div>'+
  (focused?'<div class="heading"><h2>Suivi</h2>'+btn('native-tools',ico('plus',17)+'Nouvelle','text-button')+'</div>':'')
}
function stakeExtras(s){
 const grant=s.staking?.delegation
 const details=grant?'<div class="pairs">'+dRow('Bénéficiaire',nameTag(grant.to,compact(grant.to)))+
   dRow('Part des gains',hidden?'••••':fmt(grant.bps/100)+' %')+dRow('Saisons',fmt(grant.from)+' à '+fmt(grant.through))+
   '<code>'+grant.to+'</code></div>'+btn('review-direct','Révoquer la délégation','secondary','data-mode="delegateRewards" data-revoke="yes"'):''
 const line=(mode,title,subtitle)=>btn(mode,illustration(mode)+'<span>'+title+'<small>'+subtitle+'</small></span>'+ico('chevron-right',17),'row')
 return details+'<section class="list">'+line('delegateRewards',grant?'Modifier la délégation':'Déléguer mes gains','Récompenses de staking')+
 line('roots','Vote Roots',objectives[s.objective]||'Répartition')+line('pollCreate','Consultation','Vote pondéré')+'</section>'
}
function decoratePeers(){
 const form=modal.querySelector('#native')
 if(!form?.querySelectorAll)return
 const others=vault.list().filter(a=>a.address!==active||form.dataset.mode==='assetMint')
 if(!others.length)return
 form.querySelectorAll('.peer-list').forEach(node=>node.remove())
 form.querySelectorAll('input[name=peer],input[name=second]').forEach((input,i)=>{
   if(input.readOnly)return
   const buttons=others.map(a=>btn('pick-peer',avatar(a.address,'mini')+nameTag(a.address),'person','data-index="'+i+'" data-address="'+a.address+'"')).join('')
   input.closest('.field').insertAdjacentHTML('afterend','<div class="suggestions peer-list">'+buttons+'</div>')
 })
 updateLabels()
}
function incomingBanner(){
 return '<section class="pay-request"><div class="heading"><b>Opération partagée</b>'+iconButton('dismiss-position','x','Ignorer')+'</div><code>'+incomingPosition+'</code>'+
  btn('position','Consulter','secondary','data-ref="'+incomingPosition+'"'+(!state||loading?' disabled':''))+'</section>'
}
function dismissPosition(){
 incomingPosition=''
 if(location.hash?.startsWith('#op/'))window.history.replaceState(null,'',location.pathname)
 draw()
}
function objectOpen(){
 sheet('Ouvrir une opération','<form id="lookup">'+field('Lien Kiwi ou identifiant','<input required name="ref" maxlength="160" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="Lien ou identifiant public">')+primary('Consulter')+'</form>','native-tools')
}
function shareObject(ref){
 const url=positionLink(ref)
 sheet('Partager la fiche','<div class="centered"><div class="qr request-code">'+requestQR(url)+'</div>'+badge+'</div>'+
  '<small>Ce lien public ouvre la fiche. Chaque participant garde la main sur sa signature.</small>'+
  (navigator.share?btn('share-link',ico('share-2',19)+'Partager le lien','primary','data-value="'+esc(url)+'"'):'')+
  copyBox(esc(url),'Lien public')+btn('position','Voir la fiche','secondary','data-ref="'+ref+'"'))
}
async function sharePublic(url){
 if(!parsePositionLink(url)&&![scanSite,testScan].some(base=>url.startsWith(base+'tx/')&&refId(url.slice((base+'tx/').length))))return
 if(navigator.share){
  try{await navigator.share({url});return}catch(e){if(e.name==='AbortError')return}
 }
 try{await navigator.clipboard.writeText(url);pop('Lien copié')}
 catch{if(active&&modal.open)sheet('Lien public',copyBox(esc(url),'Lien'))}
}

// Compose only a confirmed creation from the signed body and verified receipt.
// This bridge is in memory only. Replace it with the index at the next read.
function projectCreation(s,block,order){
 const {event:e,tx:{body:b},height,timestamp}=block,ref=e.id
 if(!timestamp||e.ref!==ref)return
 let object,balanceWEE,balance
 if(b.kind==='vaultCreate'){
  object={type:'vault',policy:b.policy,day:0,spent:0,lastActive:timestamp,epoch:0,sessions:[],closed:false}
  balanceWEE=b.amount
 }else if(b.kind==='assetCreate'){
  object={type:'asset',owner:e.actor,symbol:b.symbol,transferable:b.transferable,decimals:b.decimals,cap:b.cap,supply:b.amount,issued:b.amount,sealed:b.cap===b.amount}
  balance=b.amount
  s.assets=[{...object,balance,ref},...(s.assets||[])]
 }else if(['schedule','stream'].includes(b.kind)){
  object={type:b.kind,owner:e.actor,to:b.to,start:b.start,amount:b.amount,total:e.amount,claimed:0,closed:false,revocable:true,...(b.kind==='schedule'?{count:b.count,interval:b.interval}:{end:b.end})}
 }else if(b.kind==='swap'){
  object={type:'swap',give:b.give,want:b.want,owner:e.actor,amount:b.amount,price:b.price,until:b.until,to:b.to,closed:false}
 }else if(b.kind==='escrow'){
  object={type:'escrow',owner:e.actor,to:b.to,amount:b.amount,arbiter:b.arbiter,until:b.until,closed:false}
 }else if(b.kind==='campaign'){
  object={type:'campaign',owner:e.actor,raised:0,goal:b.goal,until:b.until,pledges:[],closed:false}
 }else if(b.kind==='sponsor'){
  object={type:'sponsor',owner:e.actor,to:b.to,remaining:b.amount,max:b.max,until:b.until,closed:false}
 }else if(b.kind==='bill'){
  object={type:'invoice',owner:e.actor,reference:b.reference,cap:b.cap,remaining:[b.quotaA,b.cap-b.quotaA],until:b.until,closed:false}
 }else if(b.kind==='joinOpen'||b.kind==='shareReceipt'){
  const total=b.amount??e.total
  object={type:'join',to:b.to??order?.to,total,participants:[e.actor],shares:[total],version:0}
 }else if(b.kind==='oracleCreate'){
  object={type:'oracle',owner:e.actor,label:b.label,value:b.value,version:e.version,until:b.until}
 }else if(b.kind==='pollCreate'){
  object={type:'poll',owner:e.actor,question:b.question,until:b.until,eligibleWEE:e.eligibleWEE,quorumWEE:e.quorumWEE,snapshot:e.snapshot,turnoutWEE:0,voters:0,yesWEE:0,noWEE:0,abstainWEE:0,closed:false}
 }else if(b.kind==='note'){
  object={type:'note',owner:e.actor,amount:b.amount,guardians:b.guardians,spent:null,pending:null}
 }else if(b.kind==='pip'){
  object={type:'pip',owner:e.actor,input:b.ref,recipient:b.to,amount:b.amount,guardians:order?.record?.guardians,status:'pending',votes:[],outputs:[],expires:e.expires}
 }else if(b.kind==='cover'){
  object={type:'cover',owner:e.actor,pip:b.ref,to:b.to,amount:b.amount,expires:e.expires,closed:false}
 }else if(b.kind==='moduleCreate'){
  object={type:'module',owner:e.actor,version:0,name:b.name,program:b.program,public:b.public}
 }else if(b.kind==='vaultPropose'){
  object={type:'proposal',vault:b.ref,epoch:order?.account?.epoch,votes:[e.actor],ready:null,change:b.change,expires:timestamp+60*86400000,closed:false}
 }
 if(!object||!validPosition({ref,object,balance,balanceWEE}))return
 const prior=s.portfolio
 s.portfolio={...prior,items:[{ref,height,object,balance,balanceWEE},...(prior?.items||[]).filter(i=>i.ref!==ref)]}
}
async function getDetail(s,ref,signal){
 const row=await fetchPosition(s,ref,signal,true)
 if(row.object.type==='cover'&&!row.object.closed){
  const pip=await readObject(s,row.object.pip,'pip',signal)
  if(pip.cover!==ref||pip.recipient!==row.object.to)throw Error('OBJECT')
  row.certification=pip.status
 }
 if(row.object.type==='swap'){
  const side=id=>id==='KIWI'?null:readObject(s,id,'asset',signal)
  const [give,want]=await Promise.all([side(row.object.give),side(row.object.want)])
  Object.assign(row,{give,want})
 }
 if(row.object.type==='proposal'){
  row.parent=await fetchPosition(s,row.object.vault,signal)
  if(row.parent.object.type!=='vault')throw Error('OBJECT')
 }
 return row
}
async function showPosition(ref,alive){
 if(!noteRef(ref)||!state?.v2||seedRequest)throw Error('OBJECT')
 const actor=active
 let s=state,row=await getDetail(s,ref,controller.signal)
 if(!alive()||active!==actor||!state)return
 // A post-signature refresh may finish during the tap on the new receipt.
 if(s.head!==state.head){
  s=state
  row=await getDetail(s,ref,controller.signal)
  if(!alive()||active!==actor||!state)return
  if(s.head!==state.head)throw Error('HEAD_CHANGED')
 }
 if(incomingPosition===ref)dismissPosition()
 review=null
 renderPosition(row)
}
function renderPosition(row,refresh=false){
 const ui=portfolioView()
 const content=ui.detail(row)
 if(refresh){
  const scroll=modal.scrollTop
  keepPosition(modal,()=>{modal.querySelector('.sheet-body').innerHTML=content+alertSlot})
  modal.scrollTop=scroll
  updateLabels()
 }else sheet(esc(objectNames[row.object.type]),content,'positions')
 operationSheet='detail'
 openPosition=row
 startClock(row)
}
function startClock(row){
 clearTimeout(positionTimer)
 const o=row.object
 if(o.closed||!(o.until||o.expires||o.start)||['pip','cover'].includes(o.type))return
 const before=positionInfo(row,active).status
 const update=()=>{
   if(openPosition!==row||!modal.open||!active)return
   if(foreground()&&!busy&&!review){
    if(before!==positionInfo(row,active).status)return renderPosition(row,true)
    const n=modal.querySelector('[data-earned]')
    if(n){
     const due=Math.max(0,earned(o,Date.now())-o.claimed)
     n.textContent=value(due)
     if(due+o.claimed===o.total)modal.querySelector('[data-go="cancel-schedule"]')?.remove()
    }
   }
   positionTimer=setTimeout(update,1000)
 }
 positionTimer=setTimeout(update,1000)
}
async function refreshOperations(s,signal,changed){
 if(operationSheet==='payment'){await refreshPayment(s);return}
 if(operationSheet==='accounts'&&changed){
  const pos=modal.scrollTop;accounts();modal.scrollTop=pos;return
 }
 const row=openPosition,seq=++logSequence
 if(!row||!modal.open||!s)return
 const current=()=>seq===logSequence&&!signal.aborted&&state===s&&row===openPosition&&modal.open&&!review&&!busy
 try{
  const fresh=await getDetail(s,row.ref,signal)
  if(!current())return
  // Do not collapse older pages just because an unrelated block was produced.
  if(fresh.activity.nextBefore&&row.activity.items.length>20){
   const overlap=row.activity.items.findIndex(x=>x.id===fresh.activity.items.at(-1)?.id)
   if(overlap>=0)fresh.activity={items:fresh.activity.items.concat(row.activity.items.slice(overlap+1)),nextBefore:row.activity.nextBefore}
  }
  if(JSON.stringify(row)!==JSON.stringify(fresh)||changed&&row.object.type==='vault'||row.object.type==='pip'||row.stale)renderPosition(fresh,true)
 }catch(e){if(current()&&e.name!=='AbortError'){row.stale=true;warn('Fiche à actualiser. '+reason(e))}}
}
async function moreLog(alive){
 const row=openPosition,s=state
 if(!row?.activity.nextBefore)return
 const next=await fetchPosition(s,row.ref,controller.signal,true,row.activity.nextBefore)
 if(!alive()||row!==openPosition||s!==state)return
 renderPosition({...row,activity:{items:row.activity.items.concat(next.activity.items),nextBefore:next.activity.nextBefore}},true)
}
async function morePositions(alive){
 const s=state
 if(!s?.portfolio?.nextBefore)return
 const result=await portfolioAt(s,controller.signal,s.portfolio.depth+1)
 if(!alive()||s!==state)return
 s.portfolio=result
 keepPosition(app,draw)
 if(operationSheet==='accounts'){const pos=modal.scrollTop;accounts();modal.scrollTop=pos}
 if(openPosition)renderPosition(openPosition,true)
}

function assetList(){
 const assets=(state.assets||[]).filter(a=>a.balance)
 const rows=assets.map(a=>btn('asset-view',illustration('asset')+'<span>'+esc(a.symbol)+
  '<small>'+compact(a.ref)+'</small></span><b>'+(hidden?'•••':unitText(a.balance,a.decimals))+'</b>'+ico('chevron-right',17),
  'row asset-link','data-ref="'+a.ref+'"')).join('')
 return (rows?'<section class="list pay-tools">'+rows+'</section>':'')+portfolioView().overview('home')
}
function requestBanner(){
 let details,blocked,own
 try{
  const p=readRequest(requestLink)
  details=(p.chainId===chainId?networkLabel:'Testnet')+'  '+value(p.amount)
  own=p.recipient===active
 }catch(e){details=reason(e);blocked=true}
 return '<section class="pay-request"><div class="heading"><b>Demande de paiement</b>'+iconButton('dismiss-request','x','Ignorer')+'</div>'+
  '<span>'+esc(details)+'</span>'+(own?btn('accounts','Choisir un autre compte','secondary'):
    btn('review-request','Voir la demande','secondary',blocked?'disabled':''))+'</section>'
}
function requestEditor(test){
 sheet('Demander un paiement','<form id="request" data-net="'+(test?'test':'dev')+'"><div class="pairs">'+
  dRow('Réseau',test?'Testnet':networkLabel)+dRow('Compte',nameTag(active))+'<code>'+active+'</code></div>'+
  field('Montant en KIWI','<input name="amount" required inputmode="decimal" autocomplete="off" maxlength="24" placeholder="0,00">')+
  field('Référence publique (facultatif)','<input name="ref" maxlength="24" pattern="[A-Za-z0-9_.\\-]{1,24}" spellcheck="false" autocomplete="off" placeholder="Commande-245">')+
  field('Validité','<select name="duration"><option value="15">15 minutes</option><option value="60">1 heure</option><option value="1440">24 heures</option></select>')+
  primary('Générer le QR','qr-code')+'</form>',test?'test-stake':'receive')
}
function showRequest(test,data){
 if(!(test?testState:state)?.v2)throw Error('V2')
 const n=parseAmount(data.get('amount')),memo=data.get('ref').trim(),minutes=Number(data.get('duration'))
 if(![15,60,1440].includes(minutes))throw Error('REQUEST')
 const expires=Date.now()+minutes*60000
 const url=createRequest({chainId:test?testChain:chainId,recipient:active,amount:n,memo,expires})
 sheet('Demande de paiement','<div class="centered"><div class="qr request-code">'+requestQR(url)+'</div><h3>'+kiwi(n)+' KIWI</h3>'+
  '<span class="net">'+(test?'Testnet':networkLabel)+'</span></div><div class="pairs">'+
  (memo?dRow('Référence',esc(memo)):'')+dRow('Expire le',esc(payUI().date(expires)))+'</div>'+
  (navigator.share?btn('share-request',ico('share-2',20)+'Partager le lien','primary','data-value="'+esc(url)+'"'):'')+
  copyBox(esc(url),'Lien de paiement'),test?'request-test':'request-dev')
}
function transferInfo(body){
 return (body.memo?dRow('Mémo public',esc(body.memo)):'')+(body.validUntil?
  dRow('Valide jusqu’au',esc(payUI().date(body.validUntil)))+dRow('Frais maximaux',fmt(body.maxFeeWEE)+' WEE'):'')
}
async function payRequest(link,alive){
 const p=readRequest(link)
 if(p.recipient===active)throw Error('RECIPIENT')
 const actor=active
 if(p.chainId===testChain){
  if(checkTestNonce!=null)throw Error('TRANSACTION')
  const next=await readTestStake(actor)
  if(!alive()||actor!==active)return
  if(!next.v2)throw Error('V2')
  testState=next
  const data=new Map([['peer',p.recipient],['amount',unitText(p.amount,6)],['memo',p.memo]])
  await reviewStake('call',true,data,alive,p.expires)
 }else{
  if(!state?.v2)throw Error('V2')
  draft={to:p.recipient,amount:unitText(p.amount,6),memo:p.memo}
  try{await confirm(false,alive,p.expires)}
  finally{if(alive())draft={to:'',amount:''}}
 }
 if(alive()&&requestLink){clearPaymentLink();draw()}
 if(alive())draft={to:'',amount:''}
}
function receive(){
 sheet('Recevoir',`<div class="centered"><div class="qr">${qr(active)}</div>
  <strong class="account-id">${avatar(active,'mini')}${nameTag(active)}</strong>${badge}</div>
  ${state?.v2?btn('request-dev',ico('qr-code',20)+'Demander un montant','secondary'):''}${copyBox(active)}${navigator.share?btn('share',ico('share-2',20)+'Partager mon adresse'):''}`)
}
function maxTransfer(balance,fee){
 const wee=Math.max(0,balance-fee)
 const decimals=String(wee%1000000).padStart(6,'0').replace(/0+$/,'')
 return String(Math.floor(wee/1000000))+(decimals?','+decimals:'')
}
function enterRecipient(address){
 const form=$('#send')
 form.elements.recipient.value=address
 form.elements.amount.focus()
 form.elements.amount.select()
}
function publicMemo(memo=''){
 return field('Mémo public (facultatif)','<input name="memo" maxlength="128" autocomplete="off" placeholder="Référence, commande…" value="'+esc(memo)+'">')
}
function send(){
 const others=vault.list().filter(x=>x.address!==active)
 const fee=state.transfer.feeWEE
 sheet('Envoyer',`<form id="send">
   ${field('Destinataire',`<div class="entry"><input name="recipient" enterkeyhint="next" autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off" required placeholder="Adresse kc… ou nom.kiwi" value="${esc(draft.to)}">${iconButton('scan','scan-line','Scanner un QR')}</div>`)}
   ${others.length?`<div class="suggestions">${others.map(x=>btn('target',avatar(x.address,'mini')+nameTag(x.address),'person',`data-a="${x.address}"`)).join('')}</div>`:''}
   ${field('Montant en KIWI',`<div class="entry"><input name="amount" enterkeyhint="done" inputmode="decimal" maxlength="24" autocomplete="off" placeholder="0,00" required value="${esc(draft.amount)}">${btn('max','Max','text-button','aria-label="Montant maximum après frais"'+(state.account.balanceWEE<=fee?' disabled':''))}</div>`)}
   ${state.v2?publicMemo(draft.memo):''}
   <div class="pairs">${dRow('Disponible',kiwi(state.account.balanceWEE)+' KIWI')}${dRow('Frais',fmt(fee)+' WEE')}</div>
   ${primary('Vérifier l’envoi')}${state.v2?btn('bundle',ico('users-round',18)+'Envoyer à plusieurs','text-button wide'):''}</form>`)
}
// Isolated staking sheet. Never put a Testnet account, cursor or quote into
// the home screen. Both rails use the same unlocked signing session.
function nativeTools(){
 if(!state?.v2||seedRequest)return
 review=null
 sheet('Opérations',toolsView({btn,ico})+btn('positions','Mes opérations','text-button wide'))
}
function nativeForm(mode,ref=''){
 if(!state?.v2||seedRequest)return
 const origin=openPosition
 if(origin?.object.type==='asset'&&origin.ref===ref&&!state.portfolio?.items.some(r=>r.ref===ref)){
  // An asset opened by its public link may have no entry in local holdings.
  state={...state,assets:[...(state.assets||[]).filter(a=>a.ref!==ref),{...origin.object,ref,balance:origin.balance}]}
 }
 review=null
 sheet(mode==='schedule-open'?'Suivre un programme':captions[mode],payUI().form(mode,ref,state),'native-tools')
 if(mode==='cover'&&origin?.object.type==='pip'){
   const input=modal.querySelector('input[name=peer]')
   input.value=origin.object.recipient;input.readOnly=true
 }
 if(mode==='invoicePay'&&origin?.object.type==='invoice'&&origin.object.remaining[1]&&!modal.querySelector('select[name=office]')){
   modal.querySelector('input[name=units]').closest('.field').insertAdjacentHTML('afterend',field('Quota','<select name="office"><option value="0">A</option><option value="1">B</option></select>'))
 }
 decoratePeers()
}
async function nativeReview(mode,data,alive){
 const current=state
 if(loading)throw Error('SYNCING')
 if(!current?.v2||active!==current.account.address||error||unknown||seedRequest)throw Error('TRANSACTION')
 const ui=payUI()
 if(mode==='schedule-open'){
  const ref=data.get('ref').trim()
  await showPosition(ref,alive)
  return
 }
 let version
 if(mode==='moduleRun'||mode==='join'){
  const m=await readObject(current,data.get('ref').trim(),mode==='join'?'join':'module',controller.signal)
  if(!alive()||state!==current)return
  version=m.version
 }
 const body=orderFromForm(current,mode,data,version)
 const quote=await previewAction(current,body,controller.signal)
 if(!alive()||state!==current||quote.actor!==active)return
 review={...quote,native:true}
 sheet(captions[mode],ui.summary(quote),'native-tools')
}
function stakeTabs(test){
 return '<div class="stake-tabs" role="group" aria-label="Réseau de staking">'+
  btn('stake-return',networkLabel,'stake-tab','aria-pressed="'+!test+'"')+
  btn('test-stake','Testnet','stake-tab','aria-pressed="'+test+'"')+'</div>'
}
function withdrawable(s){
 return s?.staking?.withdrawableWEE??Math.max(0,(s?.stake?.amount??0)-(s?.reservedWEE??0))
}
function stakeFigures(s){
 const held=s?.reservedWEE??0,r=s?.staking
 const base=dRow('Disponible',value(s?.account.balanceWEE))+dRow('Réservé par Sap',value(held))+(r?.validatorMinWEE?dRow('Minimum de validation',value(r.validatorMinWEE)):'')+dRow('Retirable',value(withdrawable(s)))
 if(!r)return base
 return base+dRow('Gains de staking',value(r.stakeWEE,'WEE'))+
  dRow('Primes Sap',value(r.serviceWEE,'WEE'))+dRow('Remboursements',value(r.refundWEE,'WEE'))+
  dRow('À verser',value(r.pendingWEE,'WEE'))+(r.deferredWEE?dRow('Reporté',value(r.deferredWEE,'WEE')):'')+
  (r.fractionAtoms&&r.fractionAtoms!=='0'?dRow('Fraction conservée',hidden?'••••':'0,'+r.fractionAtoms.padStart(27,'0').replace(/0+$/,'')+' WEE'):'')+
  dRow('Total versé',value(r.paidWEE,'WEE'))
}
function stakeButton(mode,label,test,disabled=false,kind='secondary'){
 return btn('stake-enter',label,kind,'data-mode="'+mode+'" data-net="'+(test?'test':'dev')+'"'+(disabled?' disabled':''))
}
const bondReserve=s=>s.v2?65:130
function stakeActions(s,test){
 if(!s)return ''
 const balance=s.account.balanceWEE,free=withdrawable(s)
 const blocked=test?checkTestNonce!=null:!!(error||loading||unknown)
 const credit=!s.account.funded&&s.grantAvailable!==false&&test?stakeButton('fund','Crédit initial',test,blocked):''
 return credit+'<div class="asset-actions">'+stakeButton('bond','Déposer',test,blocked||balance<=bondReserve(s),'primary')+
  stakeButton('unbond','Retirer',test,blocked||!free||(s.v2?balance+free:balance)<65)+'</div>'+
  (test?stakeButton('call','Envoyer sur Testnet',true,blocked||balance<=65):'')+
  (test&&s.v2?btn('request-test',ico('qr-code',18)+'Demander un montant','secondary'):'')+
  (balance<65&&free?'<p>'+(s.v2&&balance+free>=65?'Les frais de 65 WEE seront prélevés lors du retrait.':'Il faut 65 WEE pour couvrir les frais du retrait.')+'</p>':'')
}
function sapActions(s,test){
 if(!s)return ''
 const disabled=(test?checkTestNonce!=null:!!(error||loading||unknown))||s.account.balanceWEE<65
 return '<details class="stake-detail"><summary>Staking et garanties Sap</summary>'+
  '<p>Ta part des frais dépend des KIWI immobilisés et du temps de dépôt pendant la saison. Le versement a lieu à la clôture. Les frais peuvent dépasser les gains.</p>'+
  '<p>Tu peux autoriser une adresse à réserver une partie de ta caution. Trois votes à temps permettent aux gardiens de récupérer leurs frais et de partager une prime.</p>'+
  (s.v2?'<p>Sap libère la garantie au troisième vote ou, si le quorum manque, 32 blocs après l’ouverture. Dans ce cas, les gardiens qui ont voté récupèrent leurs frais sans prime.</p>':'')+
  '<div class="asset-actions">'+stakeButton('allow','Autoriser',test,disabled)+stakeButton('pipVote','Voter',test,disabled)+'</div></details>'+(!test&&s.v2?stakeExtras(s):'')
}
async function showTestStake(alive){
 review=null
 const actor=active
 sheet('Staking',stakeTabs(true)+'<p>Lecture du Testnet…</p>')
 try{
  const next=await readTestStake(actor)
  if(!alive()||actor!==active)return
  testState=next
  if(checkTestNonce!=null&&next.account.nonce>checkTestNonce)checkTestNonce=null
  renderTestStake()
 }catch(e){
  if(!alive()||actor!==active)return
  testState=null
  sheet('Staking',stakeTabs(true)+btn('test-stake','Réessayer','secondary'))
  warn(reason(e))
 }
}
function renderTestStake(){
 const s=testState
 if(!s||s.account.address!==active)return
 const list=s.blocks.map(b=>{
  const info=transactionInfo(b,active)
  return '<button type="button" class="stake-event" data-go="test-receipt" data-id="'+b.event.id+'"><span>'+esc(info.title)+'</span><b>'+signed(info.net,true)+'</b>'+
   '<small>Bloc #'+fmt(b.height)+'</small>'+(info.fee?'<small>Frais '+value(info.fee,'WEE')+'</small>':'')+(info.stakePaid?'<small>Staking '+value(info.stakePaid,'WEE')+'</small>':'')+
   '<small>'+compact(b.event.id)+ico('chevron-right',14)+'</small></button>'
 }).join('')
 const check=checkTestNonce!=null?'<p>Envoi incertain. Vérifie les opérations du compte avant de signer à nouveau.</p>'+btn('stake-check','J’ai vérifié mon activité','secondary'):''
 const season=Number.isSafeInteger(s.season?.end)?dRow('Clôture','#'+fmt(s.season.end)):''
 sheet('Staking',stakeTabs(true)+
  '<div class="detail-hero">'+illustration('stake',true)+'<h3>'+value(s.stake?.amount??0)+'</h3><small>Caution totale</small></div>'+
  '<div class="heading">'+btn('copy',compact(active)+ico('copy',14),'copy-pill')+
  btn('test-stake','Bloc #'+fmt(s.height)+ico('refresh-cw',17),'text-button')+'</div>'+
  check+stakeActions(s,true)+'<div class="pairs">'+stakeFigures(s)+season+'</div>'+sapActions(s,true)+
  '<a class="secondary" href="https://scan.kiwinetwork.org/?network=testnet&lang=fr#/staking/'+active+'" target="_blank" rel="noopener noreferrer">Voir dans KiwiScan'+ico('external-link',17)+'</a>'+
  (list?'<section><h3>Activité récente</h3>'+list+'</section>':''))
 operationSheet='test'
}
function testReceipt(id){
 if(!refId(id)||testState?.account.address!==active)return
 const b=testState.blocks.find(b=>b.event.id===id)
 if(!b)return
 const data=transactionInfo(b,active)
 const url=testScan+'tx/'+id
 sheet(esc(data.title),'<div class="detail-hero">'+illustration(data.stakePaid?'stake':b.event.kind,true)+
   '<h3>'+signed(data.net,true)+'</h3><small>'+esc(data.subtitle)+'</small></div><div class="pairs">'+
   dRow('Réseau','Testnet')+dRow('Bloc','#'+fmt(b.height))+
   (b.timestamp?dRow('Date',esc(new Date(b.timestamp).toLocaleString('fr-FR'))):'')+
   (data.fee!=null?dRow('Frais',value(data.fee,'WEE')):'')+
   (data.stakePaid?dRow('Staking',value(data.stakePaid,'WEE')):'')+'</div>'+
   (data.from?party('De',data.from):'')+(data.to?party('Vers',data.to):'')+
   copyBox(id,'Identifiant de transaction')+
   '<a class="secondary" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Voir dans KiwiScan'+ico('external-link',17)+'</a>'+
   btn('share-link',ico('share-2',17)+'Partager le reçu','secondary','data-value="'+esc(url)+'"'),'test-stake')
}
const stakeTitles={fund:'Crédit initial',bond:'Dépôt de staking',unbond:'Retrait de staking',call:'Envoi',allow:'Autorisation Sap',pipVote:'Vote Sap'}
function stakeEditor(mode,test){
 const s=test?testState:state
 if(!s||s.account.address!==active||!Object.hasOwn(stakeTitles,mode))return
 review=null
 const free=withdrawable(s)
 const max=mode==='bond'?Math.max(0,s.account.balanceWEE-bondReserve(s)):mode==='allow'?s.stake?.amount??0:free
 const peer=mode==='allow'||mode==='call'
 const peers=vault.list().filter(a=>a.address!==active)
 const pick=peer?field(mode==='call'?'Destinataire':'Propriétaire du billet','<input name="peer" autocorrect="off" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="66" placeholder="Adresse kc…" required>')+
  (peers.length?'<div class="suggestions">'+peers.map(a=>btn('stake-peer',avatar(a.address,'mini')+esc(localLabel(a.address)||compact(a.address)),'person','data-address="'+a.address+'"')).join('')+'</div>':''):''
 const limit=mode==='call'?'':btn('stake-fill','Max','text-button','data-max="'+(max/1e6).toFixed(6)+'"')
 const input=mode==='fund'?'':mode==='pipVote'?field('Identifiant de l’ordre PIP','<input name="ref" autocorrect="off" autocapitalize="off" spellcheck="false" autocomplete="off" maxlength="64" required>'):
  field(mode==='allow'?'Plafond en KIWI':'Montant en KIWI','<div class="entry"><input name="amount" inputmode="decimal" maxlength="24" autocomplete="off" placeholder="0,00" required>'+limit+'</div>')
 const note=mode==='allow'?'Saisis 0 pour révoquer cette autorisation. Les garanties en cours restent réservées.':
  mode==='bond'?(s.v2?'Le maximum conserve les frais du dépôt. Les frais de retrait pourront être déduits des fonds libérés.':'Le maximum conserve les frais du dépôt et d’un futur retrait.'):
  mode==='fund'?'Un crédit de 100 KIWI est disponible une fois par adresse.':''
 sheet(stakeTitles[mode],illustration(mode,true)+'<form id="stake-order" data-mode="'+mode+'" data-net="'+(test?'test':'dev')+'">'+
  '<div class="pairs">'+dRow('Réseau',test?'Testnet':networkLabel)+dRow('Disponible',value(s.account.balanceWEE))+
  (mode==='unbond'?dRow('Retirable',value(free)):'')+'</div>'+pick+input+(mode==='call'&&s.v2?publicMemo():'')+(note?'<p>'+note+'</p>':'')+primary('Vérifier')+'</form>',test?'test-stake':'stake-return')
}
async function reviewStake(mode,test,data,alive,expires){
 const s=test?testState:state
 if(!s||active!==s.account.address||!Object.hasOwn(stakeTitles,mode)||seedRequest||
    (test?checkTestNonce!=null:error||unknown||loading))throw Error('TRANSACTION')
 const body={chainId:test?testChain:chainId,kind:mode,nonce:s.account.nonce}
 const raw=String(data.get('amount')??'').trim()
 const peer=String(data.get('peer')??'').trim()
 if(mode==='call'||mode==='allow'){
  if(!valid(peer)||peer===active)throw Error('RECIPIENT')
 }
 if(mode==='pipVote'){
  body.ref=String(data.get('ref')??'').trim().toLowerCase()
 }else if(mode!=='fund'){
  const n=mode==='allow'&&/^0+(?:[.,]0{1,6})?$/.test(raw)?0:parseAmount(raw)
  if(mode==='call'){
   if(!test)throw Error('TRANSACTION')
   Object.assign(body,{operation:'transfer',recipient:peer,args:[n],version:s.version})
  }else{
   if(mode==='allow')body.owner=peer
   if(mode==='unbond'&&s.v2&&s.account.balanceWEE+n<65)throw Error('FUNDS')
   if(mode==='unbond'&&n>withdrawable(s))throw Error('STAKE_BOUNDS')
   if(mode==='bond'&&n+bondReserve(s)>s.account.balanceWEE)throw Error('FUNDS')
   body.amount=n
  }
 }
 const quote=await previewStake(active,s,body)
 if(!alive()||active!==quote.actor)return
 if(mode==='call'&&s.v2)Object.assign(body,transferTerms(String(data.get('memo')??'').trim(),quote.fee,expires))
 const order=quote.order
 const amount=order?.amount??body.amount??body.args?.[0]??100000000
 const detail=order?'<p>Tu approuves ce paiement en tant que gardien.</p>'+dRow('Ordre PIP','')+'<code>'+body.ref+'</code>'+
  dRow('Propriétaire','')+'<code>'+order.owner+'</code>'+dRow('Destinataire','')+'<code>'+order.recipient+'</code>':
  peer?dRow(mode==='call'?'Destinataire':'Adresse autorisée','')+'<code>'+peer+'</code>':''
 review={...quote,staking:true}
 sheet('Confirmer', '<div class="centered">'+illustration(mode,true)+'<strong>'+stakeTitles[mode]+'</strong>'+
  '<h3>'+kiwi(amount)+' KIWI</h3><span class="net">'+(test?'Testnet':networkLabel)+'</span></div>'+
  '<div class="pairs">'+dRow('Compte',compact(active))+detail+transferInfo(body)+dRow('Frais',fmt(quote.fee)+' WEE')+dRow('Solde après',kiwi(quote.balance)+' KIWI')+'</div>'+
  (mode==='allow'?'<p>'+(!amount?'Tu retires ton autorisation.':'Cette adresse pourra réserver cette caution pour ses paiements.')+'</p>':'')+
  btn('stake-sign',ico('check')+'Signer et confirmer')+btn('cancel','Annuler','text-button wide'),test?'test-stake':'stake-return')
}
async function signStake(alive){
 if((!review?.staking&&!review?.native)||review.actor!==active||seedRequest)throw Error('TRANSACTION')
 if(!navigator.onLine)throw Error('OFFLINE')
 const {body,head,actor,height,fee,bonus,balance,order,native}=review
 if(native&&['schedule','stream'].includes(body.kind)&&body.start<=Date.now())throw Error('SCHEDULE_TIME')
 const test=body.chainId===testChain
 if(test?head!==testState?.head||checkTestNonce!=null:head!==state?.head||unknown||loading||error)throw Error('HEAD_CHANGED')
 if(body.validUntil&&body.validUntil<=Date.now())throw Error('REQUEST_EXPIRED')
 const tx=await vault.sign(actor,body)
 if(!alive()||actor!==active)return
 review=null
 try{
  const r=await submit(tx,{network:body.chainId,expectedBalance:native&&['collect','cancel'].includes(body.kind)?undefined:balance,expectedAction:order,expectedHead:head,expectedHeight:height+1,expectedFee:fee,expectedBonus:bonus})
  if(!alive()||actor!==active)return
  if(test){
   testState=null
   sheet('Confirmée',illustration(body.kind,true)+'<div class="pairs">'+dRow('Réseau','Testnet')+dRow('Opération',stakeTitles[body.kind])+
    dRow('Bloc','#'+fmt(r.event.height))+dRow('Frais',value(fee,'WEE'))+dRow('Solde',value(r.account.balanceWEE))+'</div>'+
    copyBox(r.event.id,'Identifiant de transaction')+btn('share-link',ico('share-2',17)+'Partager le reçu','secondary','data-value="'+esc(testScan+'tx/'+r.event.id)+'"')+btn('test-stake','Voir mon staking'))
  }else{
   if(!hidden)pendingChange={address:actor,before:state.account.balanceWEE}
   const confirmed={event:r.event,height:r.event.height,hash:r.hash,timestamp:r.timestamp,tx:{body}}
   syncRequired=true
   state={...state,account:r.account,height:r.event.height,head:r.hash,totals:undefined,season:undefined}
   balances.set(r.event.height,r.account.balanceWEE)
   history=[confirmed,...history]
   if(native)projectCreation(state,confirmed,order)
   if(body.kind==='bond'||body.kind==='unbond')state.stake={type:'stake',owner:active,amount:r.event.locked}
   receipt(confirmed,'',0,true)
   void load()
  }
 }catch(e){
  if(!alive()||actor!==active)return
  if(e.uncertain){
   if(test)checkTestNonce=body.nonce
   else unknown={...body,checked:false}
  }
  sheet(e.uncertain?'Envoi à vérifier':'Envoi interrompu','<p>'+esc(e.uncertain?'Vérifie ton activité avant toute nouvelle signature.':reason(e))+'</p>'+
   btn(test?'test-stake':'activity','Consulter l’activité'))
  if(!test)void load()
 }
}

function backup(){
 sheet('Sauvegarde chiffrée',`<div class="centered"><div class="symbol">${ico('shield-check',36)}</div><h3>${vault.list().length} compte${vault.list().length===1?'':'s'}</h3>
  <p>Ce fichier contient toutes tes clés privées chiffrées. Il te faudra aussi ton mot de passe pour les restaurer.</p>
  <p>Conserve-les séparément. Après chaque nouvelle adresse, télécharge une nouvelle sauvegarde.</p></div>
  ${btn('export',ico('download',20)+'Télécharger le fichier')}${btn('close','Plus tard','text-button wide')}`)
}
async function confirm(fund=false,alive=()=>true,expires){
 if(!state||error||loading||unknown)throw Error('NETWORK')
 const a=state.account,transfer=state.transfer
 const amount=fund?100000000:parseAmount(draft.amount)
 let recipient=draft.to
 let resolved=null
 if(!fund){
  if(/\.kiwi$/i.test(recipient)){
   if(!/^[a-z0-9-]+\.kiwi$/i.test(recipient))throw Error('SEED_INVALID')
   resolved=await lookupSeed(recipient.slice(0,-5).toLowerCase(),controller.signal)
   if(!alive())return
   if(!resolved)throw Error('SEED_MISSING')
   recipient=resolved.owner
  }
  if(resolved&&resolved.head!==state.head)throw Error('HEAD_CHANGED')
  if(!valid(recipient))throw Error('ADDRESS')
  if(recipient===active)throw Error('RECIPIENT')
  if(amount+transfer.feeWEE>a.balanceWEE)throw Error('FUNDS')
 }
 if(fund&&a.balanceWEE>1_000_000_000_000-amount)throw Error('OVERFLOW')
 if(fund&&state.grantAvailable===false)throw Error('FUND_BUDGET')
 review={actor:active,resolved,head:state.head,height:state.height,fee:fund?0:transfer.feeWEE,bonus:fund?0:transfer.rewardWEE,body:fund?{chainId,kind:'fund',nonce:a.nonce}:
   {chainId,kind:'call',operation:'transfer',nonce:a.nonce,version:transfer.version,args:[amount],recipient,
    ...state.v2?transferTerms(draft.memo||'',transfer.feeWEE,expires):{}}}
 const fee=fund?0:transfer.feeWEE,bonus=!fund&&transfer.author===active?transfer.rewardWEE:0
 sheet(fund?'Crédit initial':'Confirmer l’envoi',`<div class="centered"><div class="symbol">${ico(fund?'coins':'arrow-up-right',36)}</div>
 <h3>${kiwi(amount)} KIWI</h3>${badge}</div>
 <div class="pairs">${dRow('Compte',nameTag(active))}${dRow('Adresse de départ',compact(active))}
 ${fund?'':dRow('Destinataire',resolved?esc(resolved.name+'.kiwi'):nameTag(recipient,'Adresse externe'))+`<code>${recipient}</code>`}
 ${transferInfo(review.body)}${dRow('Frais',fmt(fee)+' WEE')}${bonus?dRow('Prime reçue',fmt(bonus)+' WEE'):''}
 ${dRow(fund?'Crédit':state.deferredComputeWEE||state.season?.end===state.height+1?'Débit du transfert':'Débit total',kiwi(amount+fee-bonus)+' KIWI')}</div>
 ${btn('sign',ico('check',22)+(fund?'Signer et créditer':'Signer et envoyer'))}
 ${btn('cancel','Annuler','text-button wide')}`,fund?'':'send')
}
function install(){
 const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)
 const steps=ios?['Ouvre Kiwi Wallet dans Safari.','Touche Partager, puis Sur l’écran d’accueil.','Active Ouvrir comme app si proposé, puis Ajouter.']:['Ouvre Kiwi Wallet dans ton navigateur.','Ouvre le menu du navigateur.','Choisis Installer l’application ou Ajouter à l’écran d’accueil.']
 sheet('Installer Kiwi Wallet',`<div class="centered"><img class="install-art" src="icon-180.png" alt=""><h3>Kiwi Wallet</h3></div>
 <ol>${steps.map(step=>'<li>'+step+'</li>').join('')}</ol>
 <p>Installe l’app avant de créer tes comptes. Si tu as déjà un wallet, conserve une sauvegarde chiffrée pour le restaurer dans l’app.</p>
 ${promptEvent?btn('prompt','Installer maintenant'):btn('close','Compris','secondary')}`)
}
function collect(){
 const form=$('#send')
 if(form)draft={to:form.elements.recipient.value.trim(),amount:form.elements.amount.value.trim(),memo:form.elements.memo?.value.trim()||''}
}
async function run(action){
 if(busy)return
 busy=true
 const id=++operation
 const target=modal.open?modal:app
 target.setAttribute('aria-busy','true')
 target.querySelectorAll('.error').forEach(el=>el.textContent='')
 try{await action(()=>id===operation)}catch(e){
  if(id!==operation)return
  if(e.code==='CONFLICT'||e.code==='LOCKED'){lock();warn(reason(e))}
  else if(e.name!=='AbortError')warn(reason(e))
 }finally{
  target.removeAttribute('aria-busy')
  if(id===operation)busy=false
 }
}
async function signAndSend(alive){
 if(!review||review.staking||review.native||active!==review.actor||unknown||loading||error)throw Error('TRANSACTION')
 const {actor,body,resolved,head:expectedHead,height,fee,bonus}=review
 if(!expectedHead||expectedHead!==state?.head){review=null;close();void load();throw Error('HEAD_CHANGED')}
 if(!navigator.onLine)throw Error('OFFLINE')
 if(resolved){
  const current=await lookupSeed(resolved.name,controller.signal)
  if(!alive())return
  if(current?.owner!==body.recipient){
   review=null;send();throw Error('SEED_CHANGED')
  }
  if(current.head!==expectedHead){review=null;close();void load();throw Error('HEAD_CHANGED')}
 }
 if(body.validUntil&&body.validUntil<=Date.now())throw Error('REQUEST_EXPIRED')
 const tx=await vault.sign(actor,body)
 if(!alive())return
 review=null
 try{
  const result=await submit(tx,{expectedHead,expectedHeight:height+1,expectedFee:fee,expectedBonus:bonus})
  if(!alive())return
  draft={to:'',amount:''}
  if(seedRequest&&seedKinds.includes(body.kind))return finishSeed('success',result.event.id)
  if(!seedRequest&&!hidden)pendingChange={address:actor,before:state.account.balanceWEE}
  state.account=result.account
  const confirmed={event:result.event,height:result.event.height,hash:result.hash,timestamp:result.timestamp,tx:{body}}
  syncRequired=true
  state={...state,height:confirmed.height,head:confirmed.hash,totals:undefined,season:undefined}
  balances.set(confirmed.height,result.account.balanceWEE)
  history=[confirmed,...history]
  if(seedRequest&&body.kind==='fund'){
    close();pop('100 KIWI crédités')
  }else receipt(confirmed,'',0,true)
  void load()
 }catch(e){
  if(!alive())return
  if(e.uncertain)unknown={...body,checked:false}
  close()
  void load()
  if(e.uncertain){
    sheet('Envoi à vérifier',`<p>Le nœud n’a pas confirmé le résultat. Consulte ton historique avant de signer un autre envoi. Aucune nouvelle tentative automatique.</p>${link('address/'+actor,'Voir dans KiwiScan','secondary')}${btn('activity','Consulter l’activité')}`)
  }else pop(reason(e))
 }
}
document.addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.isComposing&&e.target.matches('#send input[name="recipient"]')){
  e.preventDefault()
  if(e.target.value.trim())$('#send').elements.amount.focus()
 }
})
document.addEventListener('paste',e=>{
 if(busy||!e.target.matches('#send input[name="recipient"]'))return
 const text=e.clipboardData?.getData('text/plain')?.trim()
 if(parsePositionLink(text)){
  e.preventDefault();run(alive=>showPosition(parsePositionLink(text),alive));return
 }
 if(text?.startsWith(walletSite+'#pay?')){
  e.preventDefault()
  run(alive=>payRequest(text,alive))
 }
})
document.addEventListener('input',e=>{
 if(e.target.matches('#native input[name="count"]')){
  const repeat=$('#repeat')
  repeat.hidden=Number(e.target.value)<=1
  repeat.querySelector('input').disabled=repeat.hidden
 }
 if(busy||!e.target.matches('form input'))return
 const message=(modal.open?modal:app).querySelector('.error')
 if(message)message.textContent=''
})
document.addEventListener('submit',e=>{
 e.preventDefault()
 const form=e.target
 if(busy)return
 const data=new FormData(form),password=data.get('password')
 run(async alive=>{
  switch(form.id){
   case 'create':{
    if(password!==data.get('again'))throw Error('MATCH')
    const address=await vault.create(password,data.get('label'))
    if(!alive())return
    setActive(address);backup();break
   }
   case 'unlock':
    await vault.unlock(password)
    if(alive())setActive(preferredAccount())
    break
   case 'restore':{
    const file=data.get('backup')
    if(!file?.size||file.size>65536)throw Error('SELECT')
    const text=await file.text()
    if(!alive())return
    await vault.restore(text,password)
    if(alive()){setActive(preferredAccount());pop('Portefeuille restauré')}
    break
   }
   case 'add':{
    const address=await vault.add(data.get('label'))
    if(alive()){setActive(address);backup()}
    break
   }
   case 'rename':{
    await vault.rename(active,data.get('label'))
    if(alive()){close();draw();pop('Nom enregistré')}
    break
   }
   case 'stake-order':await reviewStake(form.dataset.mode,form.dataset.net==='test',data,alive);break
   case 'request':showRequest(form.dataset.net==='test',data);break
   case 'lookup':{
    const code=data.get('ref').trim()
    await showPosition(parsePositionLink(code)||code,alive)
    break
   }
   case 'native':await nativeReview(form.dataset.mode,data,alive);break
   case 'send':collect()
    if(draft.to.startsWith(walletSite+'#pay?'))await payRequest(draft.to,alive)
    else await confirm(false,alive)
    break
  }
 })
})
document.addEventListener('pointerover',e=>{
 if(e.pointerType!=='mouse')return
 const button=e.target.closest('.art-replay')
 if(button&&!button.contains(e.relatedTarget))playArt(button)
})
document.addEventListener('click',e=>{
 playArt(e.target)
 const item=e.target.closest('[data-go]')
 if(!item||busy)return
 const go=item.dataset.go
 switch(go){
  case 'seed-cancel':finishSeed('cancel');return
  case 'retry':start();return
  case 'install':install();return
  case 'prompt':{
   const event=promptEvent;promptEvent=null;close()
   event?.prompt().catch(install);return
  }
  case 'welcome':case 'create':case 'restore':welcome(go);return
  case 'reveal':reveal(item,item.previousElementSibling.type==='password');return
  case 'cancel':case 'close':review=null;close();return
 }
 if(!active)return
 if(Object.hasOwn(schema,go)){run(()=>nativeForm(go,item.dataset.ref));return}
 switch(go){
  case 'seed-connect':if(seedRequest?.op==='connect')finishSeed('connected');return
  case 'seed-review':run(reviewSeed);return
  case 'lock':lock();return
  case 'accounts':accounts();return
  case 'add':case 'rename':{
   const rename=go==='rename'
   sheet(rename?'Modifier le nom local':'Nouvelle adresse',`<form id="${go}">${named(rename?localName(active):'Compte '+(vault.list().length+1))}${primary(rename?'Enregistrer':'Créer une adresse')}</form>`,rename?'':'accounts');return
  }
  case 'release':sheet('Vérifier l’envoi','<p>Le nonce du compte est toujours identique. Vérifie ton activité dans KiwiScan avant tout nouvel envoi. Une transaction en attente peut encore être acceptée.</p>'+link('address/'+active,'Voir dans KiwiScan','secondary')+btn('ack','J’ai vérifié mon activité'));return
  case 'ack':unknown=null;close();void load();return
  case 'select':setActive(item.dataset.a);return
  case 'home':case 'activity':case 'prefs':
   if(go!=='activity'||modal.open)selectedTab='all'
   if(!seedRequest&&go===tab&&!modal.open){window.scrollTo(0,0);return}
   if(seedRequest){seedRequest=null;window.history.replaceState(null,'',location.pathname)}
   close();tab=go;draw();window.scrollTo(0,0);if(tab==='activity'&&error)void load();return
  case 'hide':
   hidden=!hidden
   try{localStorage.setItem('kiwi-mask-balance',hidden?'1':'0')}catch{}
   draw()
   app.querySelector('[data-go="hide"]')?.focus({preventScroll:true})
   return
  case 'refresh':case 'more':void load(go==='more');return
  case 'send':if(!state||error||loading||unknown){pop(msg.NETWORK);return}review=null;send();return
  case 'receive':receive();return
  case 'native-tools':nativeTools();return
  case 'vaultCreate':case 'vaultPropose':case 'vaultVote':case 'vaultExecute':case 'moduleCreate':case 'moduleRun':
  case 'bundle':case 'refund':case 'schedule':case 'schedule-open':case 'assetCreate':case 'assetSend':
   run(()=>nativeForm(go,item.dataset.ref));return
  case 'schedule-view':case 'collect':case 'cancel-schedule':
   run(alive=>nativeReview(go==='schedule-view'?'schedule-open':go==='cancel-schedule'?'cancel':go,new Map([['ref',item.dataset.ref]]),alive))
   return
  case 'asset-view':case 'position':run(alive=>showPosition(item.dataset.ref,alive));return
  case 'positions':review=null;close();tab='activity';selectedTab='tracked';draw();window.scrollTo(0,0);return
  case 'all-activity':selectedTab='all';draw();return
  case 'positions-more':run(morePositions);return
  case 'retry-payment':void refreshPayment(state);return
  case 'positions-retry':void load();return
  case 'log-more':run(moreLog);return
  case 'object-open':objectOpen();return
  case 'dismiss-position':dismissPosition();return
  case 'share-position':shareObject(item.dataset.ref);return
  case 'share-tx':sharePublic(scanSite+'tx/'+item.dataset.ref);return
  case 'share-link':sharePublic(item.dataset.value);return
  case 'review-direct':run(alive=>nativeReview(item.dataset.mode,new Map([['ref',item.dataset.ref],['release',item.dataset.release],['revoke',item.dataset.revoke]]),alive));return
  case 'pip-review':run(alive=>reviewStake('pipVote',false,new Map([['ref',item.dataset.ref]]),alive));return
  case 'pick-peer':{
   const el=modal.querySelectorAll('input[name=peer],input[name=second]')[Number(item.dataset.index)]
   if(el&&valid(item.dataset.address)){el.value=item.dataset.address;el.dispatchEvent(new Event('input',{bubbles:true}))}
   return
  }
  case 'add-pay':{
   const rows=$('.pay-rows'),count=rows.childElementCount
   if(count>=32)return
   rows.insertAdjacentHTML('beforeend',payUI().step(count+1))
   decoratePeers()
   rows.lastElementChild.querySelector('input').focus()
   item.disabled=count+1>=32
   return
  }
  case 'remove-pay':{
   item.closest('fieldset').remove()
   modal.querySelectorAll('.pay-row legend').forEach((el,i)=>{el.textContent='Destinataire '+(i+1)})
   decoratePeers()
   modal.querySelector('[data-go="add-pay"]').disabled=false
   return
  }
  case 'native-sign':if(review?.native)run(signStake);return
  case 'request-dev':case 'request-test':requestEditor(go==='request-test');return
  case 'share-request':navigator.share({url:item.dataset.value}).catch(e=>{if(e.name!=='AbortError')pop('Partage indisponible')});return
  case 'review-request':run(alive=>payRequest(requestLink,alive));return
  case 'dismiss-request':clearPaymentLink();draw();return
  case 'scan':{
   collect()
   sheet('Scanner un QR Kiwi','<video muted playsinline aria-label="Caméra"></video><p>Place le QR Kiwi dans le cadre.</p>'+btn('send','Saisir une adresse','secondary'))
   const ctrl=camera=new AbortController()
   scan(modal.querySelector('video'),ctrl.signal).then(address=>{
    if(!ctrl.signal.aborted){
     if(parsePositionLink(address)){objectOpen();run(alive=>showPosition(parsePositionLink(address),alive))}
     else if(valid(address)){draft.to=address;send()}
     else{send();run(alive=>payRequest(address,alive))}
    }
   }).catch(err=>{
    if(!ctrl.signal.aborted){send();warn(reason(err))}
   })
   return
  }
  case 'target':enterRecipient(item.dataset.a);return
  case 'max':
   $('#send').elements.amount.value=maxTransfer(state.account.balanceWEE,state.transfer.feeWEE)
   modal.querySelector('.error').textContent=''
   return
  case 'fund':run(alive=>confirm(true,alive));return
  case 'test-receipt':testReceipt(item.dataset.id);return
  case 'test-stake':run(showTestStake);return
  case 'stake-return':review=null;assetDetail('stake');return
  case 'stake-enter':stakeEditor(item.dataset.mode,item.dataset.net==='test');return
  case 'stake-fill':$('#stake-order').elements.amount.value=item.dataset.max;return
  case 'stake-peer':$('#stake-order').elements.peer.value=item.dataset.address;return
  case 'stake-sign':if(review?.staking)run(signStake);return
  case 'stake-check':checkTestNonce=null;renderTestStake();return
  case 'sign':run(signAndSend);return
  case 'asset':case 'stake':assetDetail(go,item.dataset.back?assetScroll:0);return
  case 'asset-retry':case 'asset-more':{
   if(loading)return
   item.disabled=true;item.textContent='Lecture…'
   void load(go==='asset-more');return
  }
  case 'receipt':{
   const b=history.find(b=>b.event.id===item.dataset.id)
   if(b){
    const origin=openAsset
    assetScroll=origin?modal.scrollTop:0
    receipt(b,origin)
   }
   return
  }
  case 'receipt-json':{
   const block=history.find(row=>row.event.id===item.dataset.id)
   if(!block?.tx?.signature||!block.hash||!refId(block.event.id))return
   const a=document.createElement('a')
   const payload={format:'kiwi-signed-receipt-v1',chainId,transactionId:block.event.id,block}
   const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}))
   a.href=url
   a.download='Kiwi-'+block.event.id+'.json'
   document.body.append(a);a.click();a.remove()
   setTimeout(()=>URL.revokeObjectURL(url),60000)
   return
  }
  case 'copy':void copyPublic(item);return
  case 'share':navigator.share({text:active}).catch(e=>{if(e.name!=='AbortError')pop('Partage indisponible')});return
  case 'keys':
   sheet('Clés du compte',`<div class="centered">${avatar(active,'large')}<strong>${nameTag(active)}</strong></div>`+copyBox(active)+copyBox(active.slice(2),'Clé publique Ed25519')+
    '<p>La clé privée est chiffrée sur cet appareil. Tu peux la sauvegarder dans le fichier de ton portefeuille.</p>'+btn('backup','Sauvegarde chiffrée','secondary'));return
  case 'backup':backup();return
  case 'export':
   run(async alive=>{
    const data=await vault.backup()
    if(!alive())return
    const a=document.createElement('a')
    a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}))
    a.download='Kiwi-Wallet-'+new Date().toISOString().slice(0,10)+'.json'
    document.body.append(a);a.click();a.remove()
    setTimeout(()=>URL.revokeObjectURL(a.href),60000)
    item.textContent='Télécharger à nouveau'
    const later=modal.querySelector('.wide');if(later)later.textContent='Fermer'
   })
   return
 }
})
modal.addEventListener('cancel',e=>{e.preventDefault();if(!busy){review=null;close()}})
modal.addEventListener('click',e=>{
 if(e.target!==modal||busy)return
 const rect=modal.getBoundingClientRect()
 if(e.clientY<rect.top||e.clientY>rect.bottom||e.clientX<rect.left||e.clientX>rect.right){review=null;close()}
})
for(const event of ['pointerdown','keydown','touchstart'])document.addEventListener(event,touch,{capture:true,passive:true})
live=watchHead({enabled:foreground,ready:canRead,read:readLive,failed:liveFailure})
window.addEventListener('blur',()=>{focusLost=true;live.stop()})
window.addEventListener('focus',()=>{focusLost=false;resumeLive()})
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  clearWelcomeSeason()
  for(const button of document.querySelectorAll('[data-go="reveal"]'))reveal(button,false)
  live.stop();camera?.abort();if(modal.querySelector('video'))close()
 }else{
  focusLost=!document.hasFocus()
  if(!active)void loadWelcomeSeason()
  resumeLive()
  if(active&&foreground()&&canRead())updateLabels(true)
 }
})
window.addEventListener('hashchange',handleSeedLink)
window.addEventListener('pagehide',()=>{
 clearWelcomeSeason()
 if(active)lock()
 else{vault.lock();operation++;busy=false;close();for(const f of document.forms)f.reset()}
})
window.addEventListener('pageshow',e=>{if(e.persisted&&!active)start()})
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();promptEvent=e})
window.addEventListener('appinstalled',()=>{promptEvent=null;close();pop('Kiwi Wallet installé')})
window.addEventListener('online',()=>{if(active)resumeLive();else void loadWelcomeSeason()})
window.addEventListener('offline',()=>{
 clearWelcomeSeason()
 document.querySelector('#welcome-season')?.replaceChildren()
 live.stop()
 if(active){
  resetLabels();paintLabels()
  error=msg.OFFLINE
  draw()
  if(modal.open&&openAsset)assetDetail(openAsset,modal.scrollTop)
 }
})
if('serviceWorker' in navigator&&location.protocol==='https:'){
 const sw=navigator.serviceWorker,notice=$('#update')
 // Never interrupt an unlocked wallet, passphrase entry or a pending signature.
 function canRefresh(){
  return !busy&&!modal.open&&!review&&!unknown&&
    !Array.from(document.querySelectorAll('input')).some(el=>el.value)&&!document.hidden
 }
 function suggest(){
  if(!notice.hidden)return
  notice.hidden=false
 }
 notice.onclick=()=>{
  if(!canRefresh()){pop('Termine l’opération ou ferme le formulaire avant d’actualiser.');return}
  location.reload()
 }
 let previous=sw.controller
 sw.addEventListener('controllerchange',()=>{
   if(previous&&previous!==sw.controller)suggest()
   previous=sw.controller
 })
 sw.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
  let last=0
  function checkUpdate(){
   if(document.hidden||Date.now()-last<60000)return
   last=Date.now()
   reg.update().catch(()=>{})
  }
  document.addEventListener('visibilitychange',checkUpdate)
  window.addEventListener('online',checkUpdate)
  if(reg.active&&!reg.installing)checkUpdate()
 }).catch(()=>{})
}
initMotion()
start()
