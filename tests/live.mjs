import test from 'node:test'
import assert from 'node:assert/strict'
import {watchHead,mergePage} from '../dist/v24/live.js'
import {latestHead} from '../dist/v24/rpc.js'

const tip={network:'Devnet',chainId:'kiwi-devnet-1',height:4,head:'9'.repeat(64)}
test('the lightweight read is address-free, uncached and validates chain, height and hash',async t=>{
 let data=tip
 const calls=[]
 t.mock.method(globalThis,'fetch',async (url,options)=>{
  calls.push({url,options});return Response.json(data)
 })
 assert.deepEqual(await latestHead(),{height:4,head:tip.head})
 for(const bad of [{height:-1},{height:1.5},{head:'a0'},{network:'other'},{chainId:'wrong'}]){
  data={...tip,...bad}
  await assert.rejects(latestHead())
 }
 for(const {url,options:o} of calls){
  assert.equal(url,'https://scan.kiwinetwork.org/api/devnet/head')
  assert.equal(o.method,'GET');assert.equal(o.body,undefined)
  assert.equal(o.cache,'no-store');assert.equal(o.credentials,'omit')
 }
})
const drain=()=>new Promise(resolve=>setImmediate(resolve))
function env(t){
 const calls=[],errors=[]
 let focused=true,ready=true,now=0
 const queue=new Map()
 let i=0
 t.mock.method(globalThis,'setTimeout',(run,delay)=>{queue.set(++i,{run,delay});return i})
 t.mock.method(globalThis,'clearTimeout',id=>queue.delete(id))
 const watch=watchHead({enabled:()=>focused,ready:()=>ready,
  read:signal=>new Promise((resolve,reject)=>calls.push({signal,resolve,reject})),
  failed:(e,attempts)=>errors.push(attempts),clock:{now:()=>now}})
 function advance(delay){
  assert.equal(queue.size,1)
  const [id,job]=queue.entries().next().value
  assert.equal(job.delay,delay)
  now+=delay;queue.delete(id);void job.run()
 }
 return {watch,calls,errors,queue,advance,wait:ms=>{now+=ms},focus:b=>{focused=b},ready:b=>{ready=b}}
}
test('one tick per second while focused, no overlap, immediate foreground and cancellation',async t=>{
 const {watch,calls,queue,advance,wait,focus}=env(t)
 watch.resume();watch.resume();advance(0)
 watch.resume();wait(235)
 assert.equal(queue.size,0)
 calls[0].resolve();await drain();advance(765)
 wait(2500);assert.equal(calls.length,2)
 calls[1].resolve();await drain();advance(150)
 focus(false);watch.stop();assert.ok(calls[2].signal.aborted)
 focus(true);watch.resume();advance(0)
 calls[2].resolve();await drain();assert.equal(queue.size,0)
 calls[3].resolve();await drain();advance(1000)
 assert.equal(calls.length,5)
 focus(false);watch.stop();watch.resume();assert.equal(queue.size,0)
})
test('unavailable node backs off, recovers, and skips busy or reviewed actions',async t=>{
 const {watch,calls,errors,queue,advance,ready}=env(t)
 ready(false);watch.resume();advance(0);advance(1000);assert.equal(calls.length,0)
 ready(true);advance(1000)
 for(const delay of [2000,4000,8000,15000,15000]){
  calls.at(-1).reject(Error('offline'));await drain();advance(delay)
 }
 assert.deepEqual(errors,[1,2,3,4,4])
 calls.at(-1).resolve();await drain();advance(1000)
 watch.stop();assert.equal(queue.size,0)
})
test('keep loaded pages only with a common block, without gaps or duplicates',()=>{
 const list=(end,size)=>Array.from({length:size},(_,i)=>({height:end-i,hash:String(end-i)}))
 assert.deepEqual(mergePage(list(52,25),list(50,50),true),list(52,52))
 assert.deepEqual(mergePage(list(78,25),list(50,50),true),list(78,25))
 assert.deepEqual(mergePage(list(52,25),list(50,50),false),list(52,25))
 const fork=list(51,25);fork.at(-1).hash='other'
 assert.deepEqual(mergePage(fork,list(50,50),true),fork)
})
