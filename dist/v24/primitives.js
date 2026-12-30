export const refId=id=>typeof id==='string'&&/^[0-9a-f]{64}$/.test(id)
export const assetSymbol=x=>typeof x==='string'&&x!=='KIWI'&&x!=='WEE'&&/^[A-Z][A-Z0-9]{1,9}$/.test(x)
export const walletAddress=x=>typeof x==='string'&&/^kc[0-9a-f]{64}$/.test(x)&&x!=='kc'+'0'.repeat(64)
export const memoOK=s=>typeof s==='string'&&s.length>0&&s.length<=128&&s.trim()===s&&
  !/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(s)&&new TextEncoder().encode(s).length<=128
export const timeOK=t=>Number.isSafeInteger(t)&&t>0&&t<8640000000000000
