// A request is only a public payment draft. Neither account selection nor
// signing is implied. Keep one canonical ASCII shape for scanning and pasting.
export const walletOrigin='https://wallet.kiwinetwork.org/'
const pattern=/^#pay\?network=(kiwi-(?:devnet|testnet)-1)&to=(kc[0-9a-f]{64})&wee=([1-9][0-9]{0,12})&expires=([1-9][0-9]{12})(?:&ref=([A-Za-z0-9_.-]{1,24}))?$/
export function parseRequest(input){
 if(typeof input!=='string'||input.length>213)return null
 const fragment=input.startsWith(walletOrigin)?input.slice(walletOrigin.length):input
 const match=pattern.exec(fragment)
 if(!match||match[2]==='kc'+'0'.repeat(64)||Number(match[3])>1_000_000_000_000)return null
 return Object.freeze({chainId:match[1],recipient:match[2],amount:Number(match[3]),expires:Number(match[4]),memo:match[5]||''})
}
export function createRequest({chainId,recipient,amount,expires,memo=''}){
 const url=walletOrigin+'#pay?network='+chainId+'&to='+recipient+'&wee='+amount+'&expires='+expires+(memo?'&ref='+memo:'')
 const request=parseRequest(url)
 if(!request||request.chainId!==chainId||request.recipient!==recipient||request.amount!==amount||request.expires!==expires||request.memo!==memo)throw Error('REQUEST')
 return url
}
export function readRequest(input,now=Date.now()){
 const request=parseRequest(input)
 if(!request)throw Error('REQUEST')
 if(request.expires<=now)throw Error('REQUEST_EXPIRED')
 return request
}

// A shared object link names an existing public object only. No account,
// amount, signature request, external callback or executable instruction.
export function parsePositionLink(input){
 if(typeof input!=='string')return ''
 const fragment=input.startsWith(walletOrigin)?input.slice(walletOrigin.length):input
 const match=/^#op\/([a-f0-9]{64}(?::[01])?)$/.exec(fragment)
 return match?.[1]||''
}
export function positionLink(id){
 if(parsePositionLink('#op/'+id)!==id||!id)throw Error('OBJECT')
 return walletOrigin+'#op/'+id
}
