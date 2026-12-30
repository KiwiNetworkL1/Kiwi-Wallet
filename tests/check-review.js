// Render the actual human review from every real integration quote.
import assert from 'node:assert/strict'
import {nativeUI,captions} from '../dist/v24/forms.js'
const review=nativeUI({
 esc:x=>String(x).replaceAll('<','&lt;'),btn:(name,text)=>'<button data-go="'+name+'">'+text+'</button>',
 ico:()=>'',dRow:(k,v)=>'<b>'+k+'</b>'+v,fmt:n=>n.toLocaleString('fr-FR'),kiwi:n=>(n/1e6).toFixed(6),networkLabel:'Devnet'
})
export function checkReview(quote){
 const html=review.summary(quote)
 assert.ok(captions[quote.body.kind])
 assert.ok(html.includes(quote.actor))
 assert.ok(html.includes('Signer et confirmer'))
 assert.ok(!/undefined|NaN|Invalid Date|\[object Object\]|<script/i.test(html),quote.body.kind+' review')
 return quote
}
