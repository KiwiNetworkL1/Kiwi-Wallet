// Static wallet shell only. Never intercept RPC, signatures, or vault storage.
const cacheName='kiwi-wallet-shell-24'
const files=["/","/400Regular.woff","/700Bold.woff","/icon-180.png","/icon-192.png","/icon-512.png","/icon-mask.png","/kiwi.webp","/manifest.webmanifest","/seasons/amber.webp","/seasons/frost.webp","/seasons/jade.webp","/seasons/orbs.css","/seasons/purple.webp","/v24/actions.js","/v24/app.css","/v24/app.js","/v24/art.js","/v24/bulb.webp","/v24/coin-a.webp","/v24/coin-b.webp","/v24/compute-chip.webp","/v24/compute-tick.webp","/v24/cube.webp","/v24/details.js","/v24/extra.js","/v24/flow-loop.webp","/v24/forms.js","/v24/icons.js","/v24/insights.css","/v24/invoice.webp","/v24/join-quarter.webp","/v24/live.js","/v24/motion.css","/v24/motion.js","/v24/orbit.webp","/v24/pixels.js","/v24/portfolio.js","/v24/positions.js","/v24/primitives.js","/v24/qr.js","/v24/rebound-arc.webp","/v24/reflex-gear.webp","/v24/requests.js","/v24/roots.webp","/v24/rpc.js","/v24/sap.webp","/v24/seal.webp","/v24/seed.png","/v24/seeds.js","/v24/shield.webp","/v24/silver.webp","/v24/token.webp","/v24/vault.js","/wallet.webp"]
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const shell=await caches.open(cacheName)
 // Do not retire a working offline shell until its successor is complete.
 await shell.addAll(files.map(path=>new Request(new URL(path,self.location.origin),{cache:'reload'})))
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim()
 const obsolete=(await caches.keys()).filter(key=>/^kiwi-wallet-shell-\d+$/.test(key)&&key!==cacheName)
 await Promise.all(obsolete.map(key=>caches.delete(key)))
})()))

async function navigate(request){
 try{
  const fresh=await fetch(request,{cache:'no-store'})
  if(fresh.ok&&fresh.headers.get('content-type')?.includes('text/html'))return fresh
  return (await caches.match('/',{cacheName}))||fresh
 }catch(error){
  const stored=await caches.match('/',{cacheName})
  if(stored)return stored
  throw error
 }
}
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url)
 if(req.method!=='GET'||u.origin!==self.location.origin)return
 if(req.mode==='navigate'&&['/','/index.html','/ouvrir','/ouvrir/','/ouvrir.html'].includes(u.pathname)){
  event.respondWith(navigate(req))
  return
 }
 if(!files.includes(u.pathname)||u.pathname==='/'||u.search)return
 if(u.pathname==='/manifest.webmanifest'){
  event.respondWith(fetch(req,{cache:'no-cache'}).catch(()=>caches.match(u.pathname,{cacheName})))
  return
 }
 event.respondWith(caches.match(u.pathname,{cacheName}).then(res=>res||fetch(req)))
})
