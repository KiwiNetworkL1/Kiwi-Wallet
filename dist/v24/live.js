// Fixed cadence when a read takes under a second. Always wait for a slow
// request to finish and back off if the node is unavailable.
export function watchHead({enabled,ready,read,failed,clock=Date}){
 let timer,request,failures=0
 function stop(){
  clearTimeout(timer)
  timer=undefined
  request?.abort()
  request=undefined
  failures=0
 }
 function schedule(delay){
  if(!enabled()||request||timer!==undefined)return
  timer=setTimeout(tick,delay)
 }
 async function tick(){
  timer=undefined
  if(!enabled())return
  if(!ready()){schedule(1000);return}
  const current=request=new AbortController()
  const started=clock.now()
  try{
   await read(current.signal)
   if(request===current)failures=0
  }catch(e){
   if(request===current&&enabled()&&ready()&&e.name!=='AbortError'){
    failures=Math.min(4,failures+1)
    failed(e,failures)
   }
  }finally{
   if(request===current){
    request=undefined
    const base=failures?Math.min(15000,1000*2**failures):1000
    schedule(failures?base:Math.max(150,base-(clock.now()-started)))
   }
  }
 }
 function resume(delay=0){
  if(!enabled()){stop();return}
  if(!delay&&timer!==undefined){clearTimeout(timer);timer=undefined}
  schedule(delay)
 }
 return {stop,resume}
}

// Only keep older pages when the newest page overlaps the existing history
// on the same ledger. A gap must be paged again instead of hiding entries.
export function mergePage(newest,previous,remaining){
 if(!remaining||!newest.length)return newest
 const last=newest.at(-1)
 const i=previous.findIndex(b=>b.height===last.height&&b.hash===last.hash)
 return i<0?newest:newest.concat(previous.slice(i+1))
}
