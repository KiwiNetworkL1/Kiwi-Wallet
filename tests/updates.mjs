import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const read=path=>readFileSync(new URL('../dist/'+path,import.meta.url),'utf8')
const origin='https://wallet.kiwinetwork.org'
function worker({fail=false}={}){
 const handlers={},stores=new Map([['kiwi-wallet-shell-4',new Map([['/','old C']])],['kiwi-wallet-shell-5',new Map()],['kiwi-wallet-shell-6',new Map()],['kiwi-wallet-shell-7',new Map()],['kiwi-wallet-shell-8',new Map()],['kiwi-wallet-shell-9',new Map()],['kiwi-wallet-shell-10',new Map()],['kiwi-wallet-shell-11',new Map()],['kiwi-wallet-shell-12',new Map()],['kiwi-wallet-shell-13',new Map()],['kiwi-wallet-shell-14',new Map()],['kiwi-wallet-shell-15',new Map()],['kiwi-wallet-shell-16',new Map()],['kiwi-wallet-shell-17',new Map()],['kiwi-wallet-shell-18',new Map()],['kiwi-wallet-shell-19',new Map()],['kiwi-wallet-shell-20',new Map()],['kiwi-wallet-shell-21',new Map()],['kiwi-wallet-shell-22',new Map()],['kiwi-wallet-shell-23',new Map()],['other',new Map()]])
 let online=true,wait=0,claim=0
 const caches={
  async open(key){
   const store=new Map()
   stores.set(key,store)
   return {async addAll(requests){
    for(const req of requests){
     assert.equal(req.cache,'reload')
     if(fail)throw Error('offline')
     const path=new URL(req.url).pathname
     store.set(path,path==='/'?read('index.html'):path)
    }
   }}
  },async match(path,{cacheName}){return stores.get(cacheName)?.get(path)},
  async keys(){return [...stores.keys()]},async delete(key){stores.delete(key)}
 }
 const self={location:{origin},addEventListener:(k,fn)=>handlers[k]=fn,async skipWaiting(){wait++},clients:{async claim(){claim++}}}
 const fetch=async (req,options)=>{
   if(!online)throw Error('offline')
   assert.equal(options.cache,'no-store')
   return new Response('fresh',{headers:{'content-type':'text/html'}})
 }
 runInNewContext(read('sw.js'),{self,fetch,caches,URL,Request})
 function dispatch(k,path='/',mode='navigate',method='GET'){
  let result
  handlers[k]({request:{url:new URL(path,origin).href,method,mode},waitUntil(p){result=p},respondWith(p){result=p}})
  return result
 }
 return {dispatch,stores,counts:()=>[wait,claim],offline(){online=false}}
}
test('An upgrade claims the existing browser, keeps unrelated data and picks fresh HTML online',async()=>{
 const w=worker(),run=w.dispatch
 await run('install')
 assert.deepEqual(w.counts(),[1,0])
 await run('activate')
 assert.deepEqual(w.counts(),[1,1])
 assert.deepEqual([...w.stores.keys()],['other','kiwi-wallet-shell-24'])
 for(const path of ['/','/?v=2','/index.html','/ouvrir','/ouvrir.html'])assert.equal(await (await run('fetch',path)).text(),'fresh')
 for(const path of ['/api/devnet/status','https://scan.kiwinetwork.org/api/devnet/tx','/app.js','/v18/app.js','/v20/app.js'])assert.equal(run('fetch',path,'cors'),undefined)
 assert.equal(run('fetch','/','navigate','POST'),undefined)
 w.offline()
 for(const path of ['/','/ouvrir'])assert.match(await run('fetch',path),/\/v24\/app\.js/)
 assert.equal(await run('fetch','/v24/pixels.js','cors'),'/v24/pixels.js')
})
test('Partial downloads do not evict an older functioning shell',async()=>{
 const w=worker({fail:true})
 await assert.rejects(w.dispatch('install'),/offline/)
 assert.deepEqual(w.counts(),[0,0])
 assert.equal(w.stores.get('kiwi-wallet-shell-4').get('/'),'old C')
})
test('The recovery path bypasses both old pathname-only caches, including all JS and CSS',()=>{
 const page=read('ouvrir.html')
 assert.equal(page,read('index.html'))
 const entrypoints=[...page.matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map(m=>m[1])
 assert.equal(entrypoints.length,4)
 for(const path of entrypoints)assert.ok(path.startsWith('/v24/'))
 for(const name of ['app','details']){
  for(const [,dependency] of read('v24/'+name+'.js').matchAll(/from '(\S+)'/g)){
   const path=new URL(dependency,origin+'/v24/'+name+'.js').pathname
   assert.ok(path.startsWith('/v24/'))
   assert.ok(read(path.slice(1)).length)
  }
 }
 assert.match(read('v24/app.js'),/btn\('asset'/)
 assert.match(read('v24/app.js'),/case 'asset':case 'stake':assetDetail/)
 assert.doesNotMatch(read('v24/app.js'),/hue-\$|toLocaleUpperCase/)
})
test('The miniapp has no website footer or related offline files',()=>{
 for (const path of ['index.html','ouvrir.html','v24/app.js','v24/app.css','sw.js'])
  assert.doesNotMatch(read(path),/<footer|kiwi-footer|kiwi-signature\.png|games-gold\.webp|qwex-mark\.webp/i)
})
test('Network labels stay in the badge and network fields',()=>{
 const app=read('v24/app.js')
 assert.equal((app.match(/Devnet/g)||[]).length,1)
 assert.match(app,/class="net".*networkLabel\} public/)
 assert.match(app,/KIWI de test/)
 for(const path of ['index.html','ouvrir.html','v24/app.js','v24/details.js','manifest.webmanifest'])
  assert.doesNotMatch(read(path),/valeur monétaire|sans valeur|ne valent rien|aucune valeur/i)
})
