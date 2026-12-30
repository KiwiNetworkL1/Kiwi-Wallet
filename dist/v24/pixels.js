// Local, deterministic identicons. Names, device state and secret keys never
// participate. The PRNG is used exclusively to place and colour SVG pixels.
function sequence(address) {
  let s=2166136261
  for(const c of address)s=Math.imul(s^c.charCodeAt(0),16777619)
  return n=>{
    s=(s+0x6d2b79f5)|0
    let x=Math.imul(s^(s>>>15),1|s)
    x^=x+Math.imul(x^(x>>>7),61|x)
    return Math.floor((((x^(x>>>14))>>>0)/4294967296)*n)
  }
}

export function pixels(address) {
  const rand=sequence(address)
  const hue=rand(360), offset=(rand(2)?1:-1)*(26+rand(44))
  const color=(h,s,l)=>`hsl(${(h+360)%360},${s}%,${l}%)`
  const palette=[color(hue,43,17),color(hue,64,39),color(hue,92,66),
                 color(hue+offset,95,75),color(hue+offset,100,88)]
  const paths=palette.map(()=>'')
  // Each half-row has one anchor. Join neighbouring cells to form small
  // two-tone clusters, mirrored across the vertical axis of a 10×10 tile.
  let anchor=rand(3)+1
  for(let y=1;y<=8;y++){
    const edge=y===1||y===8
    anchor=Math.min(4,Math.max(edge?2:1,anchor+rand(3)-1))
    const accent=rand(3)===0?3:2
    for(let x=edge?2:1;x<=4;x++){
      const n=rand(100),distance=Math.abs(anchor-x)
      const tone=distance===0?(n<14?4:accent):
        distance===1?(n<30?0:n<49?1:n<80?accent:3):
        (n<56?0:n<71?1:n<93?2:3)
      if(!tone)continue
      paths[tone]+=`M${x} ${y}h1v1h-1zM${9-x} ${y}h1v1h-1z`
    }
  }
  return `<svg class="pixel-art" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><rect width="10" height="10" fill="${palette[0]}"/>${paths.map((path,i)=>path?`<path fill="${palette[i]}" d="${path}"/>`:'').join('')}</svg>`
}
