import {illustration,playArt} from '../dist/v24/art.js'
import {objectNames,objectRef,validPosition} from '../dist/v24/positions.js'
import {objectives,earned,noteRef,schema} from '../dist/v24/extra.js'
import {portfolioUI,toolsView,info as positionInfo} from '../dist/v24/portfolio.js'
import {parsePositionLink,positionLink} from '../dist/v24/requests.js'
import {nativeUI,orderFromForm,captions} from '../dist/v24/forms.js'
import {refId,unitText,transferTerms} from '../dist/v24/actions.js'
import {requestQR,qr} from '../dist/v24/qr.js'
import {createRequest,readRequest} from '../dist/v24/requests.js'
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {parseAmount} from '../dist/v24/rpc.js'
import {icons} from '../dist/v24/icons.js'
import {parseSeedRequest,prepareSeed,seedPrice,seedFee,seedReturn,seedKinds} from '../dist/v24/seeds.js'
import {pixels} from '../dist/v24/pixels.js'
import {transactionInfo} from '../dist/v24/details.js'
import {walletArtwork,faucetArtwork} from '../dist/v24/motion.js'

const dist=new URL('../dist/',import.meta.url)
const file=name=>readFileSync(new URL(name,dist),'utf8')
const source=file('v24/app.js')
const addr='kc'+'a'.repeat(64),peer='kc'+'b'.repeat(64)
const fund={timestamp:100000,height:2,event:{id:'1'.repeat(64),actor:addr,paidWEE:0,bonusWEE:0,kind:'fund',amount:100000000,height:2}}
const paid={timestamp:200000,height:4,tx:{body:{nonce:1}},event:{id:'2'.repeat(64),actor:addr,recipient:peer,paidWEE:91,bonusWEE:0,kind:'call',operation:'transfer',amount:1000000,height:4}}
function setup(){
 const app={},back={dataset:{},focus(){}}
 const modal={open:false,querySelector:()=>back,showModal(){this.open=true},close(){this.open=false},replaceChildren(){}}
 const listeners={}
 const doc={hidden:true,addEventListener:(name,fn)=>{listeners[name]=fn},querySelector:s=>s==='#modal'?modal:app,body:{classList:{add(){},remove(){}}}}
 const vault={list:()=>[{address:addr,name:'Essai <1>'},{address:peer,name:'Compte B'}]}
 const context={illustration,playArt,objectNames,objectRef,validPosition,objectives,earned,noteRef,schema,portfolioUI,toolsView,positionInfo,parsePositionLink,positionLink,clearTimeout,nativeUI,orderFromForm,captions,refId,unitText,transferTerms,requestQR,qr,createRequest,readRequest,
  queueMicrotask,parseAmount,window:{},document:doc,location:{},icons,pixels,transactionInfo,walletArtwork,faucetArtwork,vault,addr,peer,paid,fund,
  parseSeedRequest,prepareSeed,seedPrice,seedFee,seedReturn,seedKinds,lookupSeed:async()=>null}
 const run=s=>runInNewContext(s,context)
 run(source.slice(source.indexOf('const app='),source.indexOf("document.addEventListener('submit'")))
 run("active=addr;history=[paid,fund];state={height:4,account:{balanceWEE:98999909,funded:true},reservedWEE:200000,stake:{amount:600000},totals:{transactions:2,receivedWEE:100000000,sentWEE:1000091,feesWEE:91}};balances.set(4,98999909);balances.set(2,100000000);draw()")
 return {app,modal,run,back,listeners}
}

test('Assets, accounts and receipts use the same local pixel pattern',()=>{
 const {app,modal,run,back}=setup()
 assert.ok(app.innerHTML.includes(pixels(addr)))
 assert.ok(app.innerHTML.includes('Essai &lt;1&gt;'))
 assert.match(app.innerHTML,/data-go="asset"/)
 assert.match(app.innerHTML,/data-go="stake"/)
 run('accounts()')
 for(const address of [addr,peer])assert.ok(modal.innerHTML.includes(pixels(address)))
 run("assetDetail('asset')")
 assert.match(modal.innerHTML,/class="trend"/)
 assert.match(modal.innerHTML,/2 opérations/)
 run("receipt(paid,'asset')")
 assert.equal(back.dataset.back,'true')
 for(const text of ['Variation nette','1 KIWI','91 WEE','−1,000091 KIWI','Solde après','98,999909 KIWI','Compte B','network=devnet&lang=fr#/tx/'+paid.event.id,pixels(peer)])assert.ok(modal.innerHTML.includes(text),text)
 run("assetDetail('stake',100)")
 assert.equal(modal.scrollTop,100)
 assert.match(modal.innerHTML,/0,4 KIWI/)
 assert.ok(!modal.innerHTML.includes(paid.event.id))
})

test('Masked amounts stay private across sheets and unavailable history never produces a chart',()=>{
 const {run,modal}=setup()
 run("balances.clear();assetDetail('asset')")
 assert.doesNotMatch(modal.innerHTML,/class="trend"/)
 run("hidden=true;balances.set(4,98999909);balances.set(2,100000000);assetDetail('asset')")
 for(const action of ["assetDetail('asset')","assetDetail('stake')","receipt(paid)","receipt(fund)"]){
   run(action)
   assert.match(modal.innerHTML,/••••/)
   assert.doesNotMatch(modal.innerHTML,/class="trend"|[0-9] (?:WEE|KIWI)|98,999909|1,000091/)
 }
})
test('Static application cache includes every module and no test fixture',()=>{
 const shell=file('sw.js')
 const cache=runInNewContext(shell.slice(0,shell.indexOf('self.addEventListener'))+'\nfiles')
 const files=readdirSync(dist,{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(f=>!["v24","seasons"].includes(f))
 for(const name of files.filter(n=>!n.endsWith('.txt')&&!['index.html','ouvrir.html','sw.js'].includes(n)))assert.ok(cache.includes('/'+name),name)
 for(const path of cache)assert.ok(path==='/'||files.includes(path.slice(1)),path)
 assert.doesNotMatch(files.join(','),/test|fixture|demo|render\.js/)
})

test('Seeds account choice and purchase review preserve labels and full public addresses',async()=>{
 const {app,modal,run}=setup()
 run("controller={};state.account={address:addr,nonce:6,funded:false,balanceWEE:0}")
 run("seedRequest=parseSeedRequest('#seeds?op=seedClaim&name=lina&site=temp&state='+'ab'.repeat(16)+'&account='+peer);draw()")
 assert.equal(run('preferredAccount()'),peer)
 assert.ok(app.innerHTML.includes(addr))
 assert.ok(app.innerHTML.includes('lina.kiwi'))
 assert.ok(app.innerHTML.includes('Créditer'))
 assert.match(app.innerHTML,/data-go="seed-review" disabled/)
 assert.doesNotMatch(app.innerHTML,/data-go="sign"/)
 run("state.account.balanceWEE=100000000;state.account.funded=true;draw()")
 assert.doesNotMatch(app.innerHTML,/data-go="seed-review" disabled/)
 await run("reviewSeed(()=>true)")
 for(const text of ['lina.kiwi','1,000065 KIWI','65 WEE','Signer et acheter',addr])assert.ok(modal.innerHTML.includes(text),text)
 assert.equal(run('review.body.kind'),'seedClaim')
 assert.equal(run('review.body.priceWEE'),1000000)
 assert.equal(run('review.body.nonce'),6)
 run("seedRequest=parseSeedRequest('#seeds?op=connect&site=live&state='+'aa'.repeat(16));draw()")
 assert.match(app.innerHTML,/Partager mon adresse/)
 assert.doesNotMatch(app.innerHTML,/data-go="sign"|data-go="fund"/)
})

test('Primary names appear on both sides of transfers, including the account switcher and receipt',()=>{
 const {app,modal,run}=setup()
 run("primaryNames.set(addr,'soleil.kiwi');primaryNames.set(peer,'lune.kiwi');draw()")
 assert.match(app.innerHTML,/account-name[^]*soleil\.kiwi/)
 assert.match(app.innerHTML,/Envoi[^]*event-name[^]*lune\.kiwi/)
 assert.doesNotMatch(app.innerHTML,/Essai &lt;1&gt;|Compte B/)
 assert.equal(run("localName(addr)"),'Essai <1>')
 run("accounts()")
 for(const part of ['soleil.kiwi','lune.kiwi',addr,peer])assert.ok(modal.innerHTML.includes(part))
 run("assetDetail('asset')")
 assert.ok(modal.innerHTML.includes('lune.kiwi'))
 run("active=peer;tab='activity';history=[paid];draw()")
 assert.match(app.innerHTML,/Réception[^]*soleil\.kiwi/)
 run("receipt(paid)")
 for(const part of ['soleil.kiwi','lune.kiwi','data-value="'+addr+'"','data-value="'+peer+'"'])assert.ok(modal.innerHTML.includes(part))
 run("resetLabels();draw()")
 assert.match(app.innerHTML,/Compte B/)
 assert.doesNotMatch(app.innerHTML,/soleil\.kiwi|lune\.kiwi/)
 assert.equal(run("paid.event.recipient"),peer)
})
test('Seed transfers keep the name of the asset separate from the current name of the other party',()=>{
 const {run,app}=setup()
 run("primaryNames.set(peer,'pierre.kiwi');history=[{...paid,event:{...paid.event,kind:'seedTransfer',name:'rubis'}}];draw()")
 assert.match(app.innerHTML,/Transfert de Seed[^]*pierre\.kiwi[^]*rubis\.kiwi/)
 run("history=[fund];draw()")
 assert.doesNotMatch(app.innerHTML,/pierre\.kiwi/)
})
test('Only visible identities are looked up, later pages update, and stale responses cannot win',async()=>{
 const {run}=setup()
 const requests=[],nodes=[]
 const tick=()=>new Promise(resolve=>setImmediate(resolve))
 await tick()
 run("document.hidden=false;document.querySelectorAll=()=>[]")
 const setupEnv=run("(env)=>{document.querySelectorAll=()=>env.nodes;globalThis.primarySeeds=env.lookup;globalThis.navigator={onLine:true};globalThis.AbortController=env.AC}")
 setupEnv({nodes,AC:AbortController,lookup:(addresses,signal)=>new Promise(resolve=>requests.push({addresses,signal,resolve}))})
 const a=run('addr'),b=run('peer')
 const node=address=>({dataset:{walletName:address,fallback:'externe'}})
 nodes.push(node(a),node(a))
 run("updateLabels()")
 await tick()
 assert.deepEqual([...requests[0].addresses],[a])
 nodes.push(node(b))
 requests[0].resolve(new Map([[a,'rose.kiwi']]))
 await tick()
 assert.equal(nodes[0].textContent,'rose.kiwi')
 assert.deepEqual([...requests[1].addresses],[b])
 run('updateLabels(true)')
 await tick()
 assert.ok(requests[1].signal.aborted)
 requests[1].resolve(new Map([[b,'stale.kiwi']]))
 requests[2].resolve(new Map([[b,'nouveau.kiwi']]))
 await tick()
 assert.equal(nodes[2].textContent,'nouveau.kiwi')
 assert.equal(nodes[0].textContent,'Essai <1>')
 run("resetLabels()")
 assert.equal(run("primaryNames.size"),0)
})

async function liveView(){
 const env=setup()
 await new Promise(resolve=>setImmediate(resolve))
 const {mergePage}=await import('../dist/v24/live.js')
 const tick={tip:{height:4,head:'four'},reads:0,focused:true,fields:[{},{}],paint:{dataset:{}},head:{firstChild:{},closest:()=>false},form:null}
 const {run}=env
 run(`(x,merge)=>{
  Object.assign(globalThis,{navigator:{onLine:true},mergePage:merge,
    latestHead:async()=>x.tip,snapshot:async()=>{x.reads++;return x.next},
    clearTimeout:()=>{},setTimeout:()=>1,window:{scrollY:0},
    x,ctl:{aborted:false}})
  document.hidden=false;document.hasFocus=()=>x.focused
  document.querySelectorAll=s=>s==='.current-height'?[x.head]:s.includes('.balance h1')?[x.paint]:[]
  document.querySelector=s=>s==='#send'?x.form:null
  app.querySelectorAll=()=>[]
  deadline=Date.now()+300000;state.head='four'
  history[0].hash='four';history[1].hash='two'
  x.next={...state,height:5,head:'five',blocks:history,transfer:{feeWEE:91}}
  x.base=state
 }`)(tick,mergePage)
 return {...env,tick,read:()=>run('readLive(ctl)')}
}
test('live view leaves the DOM alone for a stable tip and updates only height for another account',async()=>{
 const {tick,read,run,app}=await liveView()
 const original=app.innerHTML,until=run('deadline')
 await read();assert.equal(tick.reads,0)
 tick.tip={height:5,head:'five'};await read()
 assert.equal(tick.reads,1);assert.equal(tick.head.firstChild.textContent,'Bloc #5')
 assert.equal(run('state.head'),'five')
 assert.equal(app.innerHTML,original);assert.equal(tick.paint.dataset.balanceChange,undefined)
 assert.equal(run('deadline'),until)
})
test('exact credits and debits animate once, leave a send draft untouched and respect masking',async()=>{
 const {tick,read,run,app}=await liveView()
 tick.form={querySelector:()=>null,elements:{amount:{value:'4,25'}},querySelectorAll:()=>tick.fields}
 const original=tick.form
 const change=async height=>{
  tick.tip={height,head:String(height)}
  tick.next={...tick.next,...tick.tip,account:{...tick.next.account,balanceWEE:tick.next.account.balanceWEE+(height===5?1:-1)}}
  await read()
 }
 await change(5);assert.equal(tick.paint.dataset.balanceChange,'up')
 assert.match(app.innerHTML,/98,99991/);assert.equal(tick.fields[0].textContent,'98,99991 KIWI')
 delete tick.paint.dataset.balanceChange
 await read();assert.equal(tick.paint.dataset.balanceChange,undefined)
 await change(6);assert.equal(tick.paint.dataset.balanceChange,'down')
 assert.equal(tick.form,original);assert.equal(tick.form.elements.amount.value,'4,25')
 tick.form=null;run('hidden=true');delete tick.paint.dataset.balanceChange
 await change(7);assert.equal(tick.paint.dataset.balanceChange,undefined)
 assert.doesNotMatch(app.innerHTML,/98,9999/)
})
test('ignore late account reads across lock, switch, blur, loss of network and signature review',async()=>{
 for(const boundary of ['generation++','active=peer','x.focused=false','document.hidden=true','navigator.onLine=false','busy=true','loading=true','review={}','unknown={}','ctl.aborted=true','deadline=0']){
  const {tick,read,run}=await liveView()
  tick.tip={height:5,head:'five'}
  const result=tick.next
  let release
  tick.next=new Promise(resolve=>release=resolve)
  const pending=read()
  await new Promise(resolve=>setImmediate(resolve));assert.equal(tick.reads,1)
  run(boundary);release(result);await pending
  assert.equal(run('state.head'),'four',boundary)
 }
})
test('stale snapshots never lower the wallet height',async()=>{
 const {tick,read,run}=await liveView()
 tick.tip={height:3,head:'three'}
 tick.next={...tick.next,...tick.tip}
 await assert.rejects(read(),/HEAD_CHANGED/)
 assert.equal(run('state.height'),4)
})

test('Max subtracts the fee in whole WEE and never displays trailing zeroes',()=>{
 const {run,modal}=setup()
 for(const [balance,fee,expected] of [[100000000,97,'99,999903'],[1000091,91,'1'],[500091,91,'0,5'],[92,91,'0,000001'],[90,91,'0']])
  assert.equal(run(`maxTransfer(${balance},${fee})`),expected)
 run('state.transfer={feeWEE:91};state.account.balanceWEE=91;send()')
 assert.match(modal.innerHTML,/Montant maximum après frais" disabled/)
 assert.match(modal.innerHTML,/name="recipient" enterkeyhint="next"/)
 assert.match(modal.innerHTML,/name="amount" enterkeyhint="done"/)
})
test('recipient Enter only moves focus, the review step requires a separate action',()=>{
 const {run,listeners}=setup()
 run("globalThis.jump=0;document.querySelector=()=>({elements:{amount:{focus(){jump++}}}})")
 let prevented=false
 const e={key:'Enter',target:{matches:()=>true,value:'alice.kiwi'},preventDefault(){prevented=true}}
 listeners.keydown(e)
 assert.ok(prevented)
 assert.equal(run('jump'),1)
 assert.equal(run('review'),undefined)
 listeners.keydown({...e,isComposing:true})
 assert.equal(run('jump'),1)
})
test('an invalid address and a self transfer have distinct feedback',async()=>{
 const {run}=setup()
 run("state.transfer={feeWEE:91};draft={amount:'0,1',to:'kc123'}")
 await assert.rejects(run('confirm()'),/ADDRESS/)
 run('draft.to=active')
 await assert.rejects(run('confirm()'),/RECIPIENT/)
})
test('hiding an exposed passphrase restores matching accessible label and tooltip',()=>{
 const {run}=setup()
 run("globalThis.b={previousElementSibling:{type:'password'},setAttribute(k,v){this[k]=v}};reveal(b,true)")
 assert.equal(run('b.previousElementSibling.type'),'text')
 assert.equal(run('b.title'),'Masquer le mot de passe')
 run('reveal(b,false)')
 assert.equal(run('b.previousElementSibling.type'),'password')
 assert.equal(run('b["aria-label"]'),run('b.title'))
})
test('a clipboard refusal selects the complete public address instead of the short label',async()=>{
 const {run}=setup()
 run(`globalThis.navigator={};modal.open=true;globalThis.selected=''
  modal.querySelectorAll=()=>[{textContent:'kc…'},{textContent:addr}]
  window.getSelection=()=>({selectAllChildren(el){selected=el.textContent}})
  modal.querySelector=()=>null;globalThis.clearTimeout=()=>{}`)
 await run("copyPublic({isConnected:true,dataset:{}})")
 assert.equal(run('selected'),addr)
})

test('Current and historic seasons remain separate, with a network-specific link and checked orb paths',()=>{
 const {app,modal,run}=setup()
 run("state.season={number:11,tone:'purple',label:'Purple 3'};draw()")
 assert.match(app.innerHTML,/href="https:\/\/scan\.kiwinetwork\.org\/\?network=devnet&lang=fr#\/seasons"/)
 assert.match(app.innerHTML,/src="\/seasons\/purple\.webp">Purple 3/)
 run("paid.event.season={number:10,tone:'amber',label:'Amber 3',harvest:true};receipt(paid)")
 assert.match(modal.innerHTML,/Récolte[^]*#\/seasons\/10"[^]*amber\.webp">Amber 3/)
 assert.doesNotMatch(modal.innerHTML,/Purple 3/)
 run("delete paid.event.season;receipt(paid)")
 assert.doesNotMatch(modal.innerHTML,/season-orb/)
 for(const invalid of ['null',"{number:1,tone:'purple',label:'Jade 1'}","{number:42,label:'<svg>'}","{number:0}"]){
   assert.equal(run('seasonLink('+invalid+')'),'')
 }
 run("error='offline';draw()")
 assert.doesNotMatch(app.innerHTML,/season-orb/)
})
test('Current season advances at a new head even when account balance and activity are unchanged',async()=>{
 const {tick,read,run,app}=await liveView()
 run("state.season={number:4,tone:'frost',label:'Frost 1'};draw()")
 assert.match(app.innerHTML,/Frost 1/)
 tick.next.season={number:5,tone:'jade',label:'Jade 2'}
 tick.tip={height:5,head:'five'}
 await read()
 assert.match(app.innerHTML,/Jade 2/)
 assert.doesNotMatch(app.innerHTML,/Frost 1/)
 assert.equal(tick.paint.dataset.balanceChange,undefined)
})

test('Harvest receipt separates posted and deferred amounts, preserves masking and omits unrelated signatory',()=>{
 const {run,modal,app}=setup()
 run(`
  const closing={height:115,timestamp:340000,tx:{body:{nonce:201}},event:{id:'3'.repeat(64),actor:peer,
    kind:'seasonPlay',height:115,paidWEE:65,bonusWEE:0,season:{harvest:true,number:1,tone:'jade',label:'Jade 1',
      settlements:[{winner:addr,sponsor:peer,deferred:false,amount:1000000},{winner:addr,sponsor:peer,deferred:true,amount:100000}],
      refunds:[{recipient:addr,amount:500000,deferred:false}]}}}
  history.unshift(closing);balances.set(115,100499909);state.totals.transactions=3
  draw();receipt(closing)
 `)
 assert.match(app.innerHTML,/Récolte[^]*Jade 1/)
 assert.match(modal.innerHTML,/Prime de saison[^]*1 KIWI[^]*Remboursement[^]*0,5 KIWI[^]*Crédit différé[^]*0,1 KIWI/)
 assert.match(modal.innerHTML,/Variation nette[^]*\+1,5 KIWI/)
 assert.doesNotMatch(modal.innerHTML,/Signataire|Nonce/)
 run('hidden=true;receipt(closing)')
 assert.doesNotMatch(modal.innerHTML,/\d (KIWI|WEE)/)
 assert.match(modal.innerHTML,/Jade 1/)
})

test('The issuance receipt shows the beneficiary and a zero debit for the signing authority',()=>{
 const {run,modal}=setup()
 run(`
 const issue={height:5,timestamp:200000,chainId:'kiwi-devnet-1',
   tx:{publicKey:addr.slice(2),body:{kind:'mint',chainId:'kiwi-devnet-1',nonce:2,recipient:peer,amount:3000000,day:0}},
   event:{height:5,id:'8'.repeat(64),actor:addr,recipient:peer,kind:'mint',operation:'mint',day:0,amount:3000000,paidWEE:0,bonusWEE:0}}
 history=[issue];state.totals=null;balances.clear()
 receipt(issue)
 `)
 for(const item of ['Émission','Montant émis','3 KIWI','Signataire',addr,peer,'Variation nette','0 KIWI'])
  assert.ok(modal.innerHTML.includes(item),item)
 assert.doesNotMatch(modal.innerHTML,/−3 KIWI/)
 run('active=peer;receipt(issue)')
 assert.match(modal.innerHTML,/Émission/)
 assert.match(modal.innerHTML,/\+3 KIWI/)
 assert.doesNotMatch(modal.innerHTML,/Montant émis/)
})
test('Staking sheets expose both rails, explain reward components and keep balances separate',()=>{
 const {run,app,modal}=setup()
 run("state.stake=null;state.reservedWEE=0;state.account.address=active;draw()")
 assert.match(app.innerHTML,/data-go="stake"/)
 run("state.staking={stakeWEE:300,serviceWEE:5,refundWEE:65,paidWEE:370,pendingWEE:0,deferredWEE:0};assetDetail('stake')")
 for(const text of ['Déposer','Retirer','300 WEE','5 WEE','65 WEE','370 WEE','Testnet'])assert.ok(modal.innerHTML.includes(text),text)
 run("testState={account:{address:active,balanceWEE:0,funded:false},height:2,blocks:[],stake:null,reservedWEE:0};renderTestStake()")
 assert.match(modal.innerHTML,/Crédit initial/)
 assert.doesNotMatch(modal.innerHTML,/300 WEE|370 WEE|98,999909/)
 run("testState.account.funded=true;testState.account.balanceWEE=10000000;stakeEditor('bond',true)")
 assert.match(modal.innerHTML,/data-net="test"/)
 assert.match(modal.innerHTML,/9.999870/)
 assert.equal(run("state.account.balanceWEE"),98999909)
})

test('v24 payment controls are hidden on unupgraded RPCs and visible on v2',async()=>{
 const {app,modal,run}=setup()
 run('state.transfer={feeWEE:91,version:2,rewardWEE:2};state.account.address=addr;state.account.nonce=1;state.head="ab".repeat(32);send()')
 assert.doesNotMatch(app.innerHTML,/native-tools/)
 assert.doesNotMatch(modal.innerHTML,/name="memo"/)
 run('state.v2=true;draw();send()')
 assert.match(app.innerHTML,/native-tools/)
 assert.match(modal.innerHTML,/name="memo"/)
 run('draft={to:peer,amount:"1,1",memo:"Ref<12>"}')
 await run('confirm()')
 assert.match(modal.innerHTML,/Ref&lt;12&gt;/)
 assert.match(modal.innerHTML,/Frais maximaux/)
 assert.equal(run('review.body.args[0]'),1100000)
 assert.equal(run('review.body.maxFeeWEE'),91)
 assert.equal(run('review.body.memo'),'Ref<12>')
 assert.ok(run('review.body.validUntil>Date.now()'))
 run('nativeTools()')
 for(const name of ['Bundle','Clock','Accounts','Assets','Modules'])assert.ok(modal.innerHTML.includes(name))
 for(const name of ['vaultCreate','vaultPropose','vaultVote','vaultExecute','moduleCreate','moduleRun','bundle','assetCreate','schedule','schedule-open','refund']){
  run('nativeForm('+JSON.stringify(name)+')')
  assert.match(modal.innerHTML,/form id="native"/)
  assert.doesNotMatch(modal.innerHTML,/undefined|<script/)
 }
})
test('Payment links require confirmation and never auto-sign or change the selected account',async()=>{
 const {app,modal,run}=setup()
 run('globalThis.navigator={};window.history={replaceState(){}};state.v2=true;state.transfer={feeWEE:91,version:2,rewardWEE:2};state.account.address=addr;state.account.nonce=1;state.head="ab".repeat(32);showRequest(false,new Map([["amount","2.1"],["ref","Order-18"],["duration","15"]]))')
 assert.match(modal.innerHTML,/viewBox="0 0 65 65"/)
 run('location.hash=requestLink=createRequest({chainId,recipient:peer,amount:2100000,expires:Date.now()+60000,memo:"Order-18"}).slice(walletSite.length);draw()')
 assert.match(app.innerHTML,/Voir la demande/)
 assert.equal(run('review'),undefined)
 await run('payRequest(requestLink,()=>true)')
 assert.equal(run('review.body.memo'),'Order-18')
 assert.equal(run('review.body.recipient'),peer)
 assert.equal(run('review.body.args[0]'),2100000)
 assert.equal(run('active'),addr)
 assert.match(modal.innerHTML,/Signer et envoyer/)
})
test('Assets are rendered with their decimal places, separately from WEE, and respect masking',()=>{
 const {app,modal,run}=setup()
 run(`state.v2=true
  state.assets=[{symbol:'EXM',balance:105,decimals:2,transferable:true,ref:'e'.repeat(64)}]
  const token={height:5,timestamp:5,tx:{body:{}},event:{height:5,actor:peer,from:peer,to:addr,kind:'assetSend',amount:105,
    paidWEE:65,bonusWEE:0,symbol:'EXM',decimals:2,id:'f'.repeat(64),ref:'e'.repeat(64)}}
  history.unshift(token);draw();receipt(token)`)
 for(const html of [app.innerHTML,modal.innerHTML]){
  assert.match(html,/\+1,05 EXM/)
  assert.doesNotMatch(html,/1,05 KIWI/)
 }
 run('hidden=true;draw();receipt(token)')
 for(const html of [app.innerHTML,modal.innerHTML])assert.doesNotMatch(html,/1,05/)
})
test('Low-liquid-balance withdrawals work when the account can cover fees from released principal',()=>{
 const {modal,run}=setup()
 run('state.account.balanceWEE=0;state.v2=true;state.staking={stakeWEE:1,serviceWEE:0,refundWEE:0,paidWEE:1,pendingWEE:0,deferredWEE:0,fractionAtoms:"500000000000000000000000000"};assetDetail("stake")')
 assert.match(modal.innerHTML,/0,5 WEE/)
 assert.match(modal.innerHTML,/data-mode="unbond" data-net="dev">Retirer/)
 run('state.v2=false;assetDetail("stake")')
 assert.match(modal.innerHTML,/data-mode="unbond" data-net="dev" disabled/)
})

const sharedFixture=`
 state.v2=true;state.account.address=active;state.account.nonce=4
 const vref='9'.repeat(64),pref='d'.repeat(64)
 const shared={ref:vref,height:4,object:{type:'vault',spent:0,day:0,epoch:0,sessions:[],closed:false,
  policy:{owners:[peer,addr],threshold:2,limit:5000000,delay:0,allowed:[],guardians:[],recovery:0,heir:null,inactivity:0}},
  balanceWEE:12345000,activity:{items:[{id:vref,actor:peer,height:4,timestamp:12345,kind:'vaultCreate'}]}}
 const proposal={ref:pref,object:{type:'proposal',epoch:0,vault:vref,change:{type:'payment',to:peer,amount:4678000},
  votes:[peer],ready:null,expires:Date.now()+60000,closed:false},parent:shared,activity:{items:[]}}
 state.portfolio={items:[shared,proposal],depth:1,nextBefore:null}
 globalThis.setTimeout=()=>1
`
test('Joint funds and approvals surface on the home screen and in both account and activity menus, with no personal history',()=>{
 const {run,app,modal}=setup()
 run(sharedFixture+';history=[];draw()')
 for(const text of ['Compte partagé','12,345 KIWI','À approuver','4,678 KIWI','glass-stake','sap.webp','coin-b.webp'])assert.ok(app.innerHTML.includes(text),text)
 assert.ok(app.innerHTML.indexOf('À approuver')<app.innerHTML.indexOf('Compte partagé'))
 run('accounts()')
 assert.match(modal.innerHTML,/Comptes partagés/)
 assert.match(modal.innerHTML,/data-go="position"/)
 run("tab='activity';selectedTab='tracked';draw()")
 assert.match(app.innerHTML,/Compte partagé/)
 assert.match(app.innerHTML,/À approuver/)
 run('renderPosition(shared)')
 for(const text of ['Cosignataire','Proposer un paiement','Alimenter le compte','Partager','Plafond quotidien','Trésorerie créée','À approuver'])assert.ok(modal.innerHTML.includes(text),text)
 run('hidden=true;renderPosition(shared);draw()')
 for(const page of [modal.innerHTML,app.innerHTML])assert.doesNotMatch(page,/12,345|4,678|5 KIWI|<progress/)
 run('active="kc"+"3".repeat(64);renderPosition(shared)')
 assert.doesNotMatch(modal.innerHTML,/Alimenter le compte|Proposer un paiement/)
})
test('Each cosigner sees only the next allowed action, and a third party gets a read-only proposal',()=>{
 const {run,modal}=setup()
 run(sharedFixture+';renderPosition(proposal)')
 assert.match(modal.innerHTML,/data-mode="vaultVote"/)
 run('active=peer;renderPosition(proposal)')
 assert.doesNotMatch(modal.innerHTML,/data-mode="vaultVote"/)
 run('proposal.object.ready=Date.now()-1;proposal.object.votes.push(addr);renderPosition(proposal)')
 assert.match(modal.innerHTML,/data-mode="vaultExecute"/)
 assert.doesNotMatch(modal.innerHTML,/data-mode="vaultVote"/)
 run('active="kc"+"4".repeat(64);renderPosition(proposal)')
 assert.doesNotMatch(modal.innerHTML,/data-go="review-direct"/)
 assert.match(modal.innerHTML,/Lecture seule/)
 run('active=addr;proposal.object.closed=true;renderPosition(proposal)')
 assert.doesNotMatch(modal.innerHTML,/data-go="review-direct"/)
})
test('Confirmed account creation is visible before a follow-up read and does not duplicate',()=>{
 const {run,app}=setup()
 run(sharedFixture+`;state.portfolio.items=[];const block={tx:{body:{kind:'vaultCreate',policy:shared.object.policy,amount:shared.balanceWEE}},height:5,timestamp:1,event:{ref:vref,id:vref,actor:active}}
 projectCreation(state,block);projectCreation(state,block);draw()`)
 assert.equal(run('state.portfolio.items.length'),1)
 assert.match(app.innerHTML,/12,345 KIWI/)
 assert.equal(run('state.account.balanceWEE'),98999909)
})
test('A tap on the receipt during a post-signature refresh still opens the correct detail',async()=>{
 const {run,modal}=setup()
 run(sharedFixture+`;state.head='one';controller={signal:{}};globalThis.fetchPosition=async()=>{state={...state};return shared}`)
 await run('showPosition(vref,()=>true)')
 assert.match(modal.innerHTML,/Plafond quotidien/)
 run(`let reads=0;fetchPosition=async()=>{reads++;state={...state,head:'two'};return shared}`)
 await run('showPosition(vref,()=>true)')
 assert.equal(run('reads'),2)
})
test('A treasury changes at a new head without a personal movement, and a temporary outage retains the last known state',async()=>{
 const {run,read,tick,app}=await liveView()
 run(sharedFixture+`;draw();x.next.v2=true;x.next.portfolio={items:[{...shared,balanceWEE:13000100}],depth:1,nextBefore:null}`)
 tick.tip={height:5,head:'five'};await read()
 assert.match(app.innerHTML,/13,0001 KIWI/)
 assert.doesNotMatch(app.innerHTML,/12,345 KIWI/)
 assert.equal(tick.paint.dataset.balanceChange,undefined)
 tick.tip={height:6,head:'six'}
 tick.next={...tick.next,...tick.tip,portfolio:{items:[],unavailable:true,depth:1}}
 await read()
 assert.match(app.innerHTML,/13,0001 KIWI/);assert.match(app.innerHTML,/Suivi à actualiser/)
 const count=tick.reads
 await read()
 assert.equal(tick.reads,count)
 run("retryPortfolioAt=0")
 tick.next={...tick.next,portfolio:{items:[],depth:1}}
 await read()
 assert.doesNotMatch(app.innerHTML,/Suivi à actualiser|13,0001 KIWI/)
})
test('Shared links support note outputs and never embed account, key or payment instructions',()=>{
 const {run,modal}=setup()
 const id='9'.repeat(64)
 for(const ref of [id,id+':0',id+':1']){
  assert.equal(parsePositionLink(positionLink(ref)),ref)
  assert.equal(parsePositionLink('#op/'+ref),ref)
  for(const payload of ['?amount=10','&sign=1','#','/a',':2'])assert.equal(parsePositionLink(positionLink(ref)+payload),'')
  assert.equal(parsePositionLink('https://another.example/#op/'+ref),'')
 }
 run(sharedFixture+';globalThis.navigator={};shareObject(vref)')
 assert.ok(modal.innerHTML.includes(positionLink(id)))
 assert.match(modal.innerHTML,/viewBox="0 0 65 65"/)
 assert.ok(!modal.innerHTML.includes(addr))
 assert.doesNotMatch(modal.innerHTML,/data-go="(?:native-sign|sign|stake-sign)"/)
 assert.equal(run('active'),addr)
})
test('Staking uses the layered illustration and separates the two networks throughout a receipt',()=>{
 const {run,modal}=setup()
 run(sharedFixture+`;stakeEditor('bond',false)`)
 assert.match(modal.innerHTML,/glass-stake/)
 assert.match(modal.innerHTML,/data-max="98.999844"/)
 run('testState={...state,blocks:[paid]};renderTestStake()')
 assert.match(modal.innerHTML,/data-go="test-receipt"/)
 run('testReceipt(paid.event.id)')
 assert.match(modal.innerHTML,/network=testnet/)
 assert.doesNotMatch(modal.innerHTML,/network=devnet/)
})
test('Asset swap presents the two distinct assets, the reserve and the correct action for each side',()=>{
 const {run,modal}=setup()
 run(sharedFixture+`;state.assets=[{ref:pref,symbol:'POM',transferable:true,decimals:2,balance:500}];nativeForm('swap',pref)`)
 for(const item of ['POM','name="give"','name="want"','Quantité totale demandée','Acheteur autorisé'])assert.ok(modal.innerHTML.includes(item),item)
 run(`const offer={ref:vref,object:{type:'swap',give:pref,want:'KIWI',amount:125,price:2250000,owner:peer,to:addr,until:Date.now()+50000,closed:false},give:state.assets[0]};renderPosition(offer)`)
 for(const item of ['1,25 POM','2,25 KIWI','Accepter l’échange'])assert.ok(modal.innerHTML.includes(item),item)
 run('active=peer;renderPosition(offer)')
 assert.match(modal.innerHTML,/Retirer l’offre/)
 assert.doesNotMatch(modal.innerHTML,/Accepter l’échange/)
 run('offer.object.closed=true;renderPosition(offer)')
 assert.doesNotMatch(modal.innerHTML,/data-go="review-direct"/)
})
test('Refund and Join actions mirror the latest receipt state, including partial repayments',()=>{
 const {run}=setup()
 run(sharedFixture+`;const record={from:peer,to:addr,amount:2700000,refunded:0}`)
 assert.match(run('receiptActions(record,vref,addr)'),/Rembourser/)
 assert.match(run('receiptActions(record,vref,peer)'),/Partager la dépense/)
 run('record.refunded=200000')
 assert.match(run('receiptActions(record,vref,addr)'),/2,5 KIWI/)
 assert.doesNotMatch(run('receiptActions(record,vref,peer)'),/Partager la dépense/)
 run('record.refunded=record.amount')
 assert.doesNotMatch(run('receiptActions(record,vref,addr)'),/data-go="refund"/)
 run('record.refunded=0;record.shared=pref')
 assert.match(run('receiptActions(record,vref,addr)'),/Voir la dépense partagée/)
 assert.doesNotMatch(run('receiptActions(record,vref,addr)'),/data-go="refund"/)
 assert.equal(run("receiptActions(record,vref,'kc'+'f'.repeat(64))"),'')
})
test('Coverage is actionable only at resolution. Certified payments link to the two actual note outputs',()=>{
 const {run,modal}=setup()
 run(sharedFixture+`;const c={ref:vref,object:{type:'cover',amount:750000,pip:pref,owner:addr,to:peer,expires:1000,closed:false},certification:'pending'}
 renderPosition(c)`)
 assert.doesNotMatch(modal.innerHTML,/data-mode="settleCover"/)
 run("c.certification='open';renderPosition(c)")
 assert.match(modal.innerHTML,/data-mode="settleCover"/)
 run(`renderPosition({ref:pref,object:{type:'pip',owner:peer,recipient:addr,status:'open',guardians:[],votes:[],amount:2500000,expires:100,outputs:[pref+':0',pref+':1']}})`)
 assert.match(modal.innerHTML,/Billet du bénéficiaire/)
 assert.match(modal.innerHTML,/Monnaie rendue/)
 assert.match(modal.innerHTML,/data-mode="pipIndex"/)
 assert.doesNotMatch(modal.innerHTML,/data-go="pip-review"/)
})
test('Every illustrated action references local layers and every registered wallet operation has a label',async()=>{
 const {actions}=await import('../dist/v24/actions.js')
 for(const kind of actions){
  assert.ok(captions[kind],kind)
  for(const [,path] of illustration(kind).matchAll(/src="\/(.*?)"/g)){
   assert.ok(readFileSync(new URL(path,dist)).length>0,path)
  }
 }
 assert.equal(actions.length,new Set(actions).size)
})
test('Deposit max includes the fee only where withdrawals can pay their own fee',()=>{
 const {run,modal}=setup()
 run(sharedFixture+";state.account.balanceWEE=150;stakeEditor('bond',false)")
 assert.match(modal.innerHTML,/data-max="0.000085"/)
 run("state.v2=false;stakeEditor('bond',false)")
 assert.match(modal.innerHTML,/data-max="0.000020"/)
})
