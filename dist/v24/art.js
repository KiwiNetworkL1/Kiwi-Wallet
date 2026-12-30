// Compositions reuse the glass layers from Kiwi's illustrated guides.
const scenes={
 stake:['silver','coin-b','coin-a','sap','silver'],
 vault:['shield','seal','silver'],
 proposal:['invoice','seal','silver'],
 asset:['token','coin-b','silver'],
 module:['compute-chip','reflex-gear','silver'],
 bundle:['invoice','invoice','compute-tick'],
 clock:['orbit','coin-a','silver'],
 refund:['rebound-arc','coin-b','silver'],
 join:['join-quarter','join-quarter','join-quarter','join-quarter'],
 invoice:['invoice','coin-a','silver'],
 pay:['coin-b','coin-a','silver'],
 poll:['invoice','compute-tick','silver'],
 roots:['roots','silver'],
 oracle:['bulb','silver'],
 stream:['flow-loop','coin-a','silver'],
 seed:['seed','silver'],
 campaign:['cube','coin-b','silver'],
 pip:['sap','shield','silver']
}
const families={
 bond:'stake',unbond:'stake',allow:'pip',pipVote:'pip',delegateRewards:'stake',
 vaultCreate:'vault',vaultDeposit:'vault',vaultPropose:'proposal',vaultVote:'proposal',vaultExecute:'proposal',
 assetCreate:'asset',assetSend:'asset',assetMint:'asset',assetBurn:'asset',assetSeal:'asset',
 moduleCreate:'module',moduleRun:'module',schedule:'clock',collect:'clock',cancel:'clock',
 joinOpen:'join',shareReceipt:'join',bill:'invoice',billCancel:'invoice',invoicePay:'invoice',
 oracleCreate:'oracle',oracleUpdate:'oracle',escrow:'vault',resolve:'vault',pledge:'campaign',settleCampaign:'campaign',
 pollCreate:'poll',pollVote:'poll',pollClose:'poll',seedClaim:'seed',seedPrimary:'seed',seedTransfer:'seed',
 sponsor:'pay',swap:'refund',swapCancel:'refund',fill:'refund',cover:'pip',settleCover:'pip',note:'invoice',noteCash:'invoice'
}
export function illustration(kind,big=false){
 const scene=Object.hasOwn(scenes,kind)?kind:Object.hasOwn(families,kind)?families[kind]:'pay'
 const layers=scenes[scene].map(k=>'<img alt="" draggable="false" src="/v24/'+k+(k==='seed'?'.png':'.webp')+'">').join('')
 const group='<i class="glass glass-'+scene+'" aria-hidden="true">'+layers+'</i>'
 return big?'<button type="button" class="art-replay" aria-label="Animer l’illustration">'+group+'</button>':group
}
export function playArt(target){
 const el=target?.closest?.('.art-replay')
 if(!el||el.classList.contains('replaying')||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return
 el.classList.add('replaying')
 setTimeout(()=>el.classList.remove('replaying'),800)
}
