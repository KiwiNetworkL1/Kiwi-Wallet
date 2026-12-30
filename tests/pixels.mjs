import {test} from 'node:test'
import assert from 'node:assert/strict'
import {pixels} from '../dist/v24/pixels.js'
const address=i=>'kc'+i.toString(16).padStart(64,'0')
test('Pixel patterns are local, stable and sensitive even to changes at the end of an address',()=>{
  const icons=new Set()
  for(let i=0;i<512;i++){
    const id=address(i),art=pixels(id)
    assert.equal(pixels(id),art)
    assert.doesNotMatch(art,/href|<text|style=|<image|<script/)
    assert.ok(!art.includes(id))
    icons.add(art)
  }
  assert.equal(icons.size,512)
  assert.ok(!pixels('"><script>alert(1)</script>').includes('script'))
})
test('Every avatar is an integer pixel grid with a clear edge and a symmetric pattern',()=>{
 for(let i=0;i<100;i++){
   const places=new Map()
   for(const [,fill,d] of pixels(address(i)).matchAll(/<path fill="([^"]+)" d="([^"]+)"/g)){
    for(const [,x,y] of d.matchAll(/M([1-8]) ([1-8])h1v1h-1z/g))places.set(x+','+y,fill)
   }
   assert.ok(places.size>=16)
   for(const [cell,paint] of places){
     const [x,y]=cell.split(',')
     assert.equal(places.get(9-x+','+y),paint)
   }
 }
})
