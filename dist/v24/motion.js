// The three droplets are cut from the same artwork as the wallet.
function artwork(small) {
 const size=small?72:480
 return `<button type="button" class="kw-art ${small?'kw-small':'illustration'}" aria-label="Illuminer le portefeuille">
  <span class="kw-drift" aria-hidden="true">
   <span class="kw-glass">
    <img src="wallet.webp" alt="" width="${size}" height="${size}" draggable="false">
    <span class="kw-reflection"></span>
    <span class="kw-spark"></span>
    ${small?'':'<span class="kw-seeds"><i></i><i></i><i></i></span>'}
   </span>
  </span>
 </button>`
}
export const walletArtwork=artwork(false)
export const faucetArtwork=artwork(true)

// Delegate once, including after lock, navigation and balance refreshes.
export function initMotion(){
 document.addEventListener('click',event=>{
  const art=event.target.closest('.kw-art')
  if(!art||art.classList.contains('kw-lit'))return
  art.classList.add('kw-lit')
  setTimeout(()=>art.classList.remove('kw-lit'),850)
 })
}
