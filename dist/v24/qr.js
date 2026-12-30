import {parseRequest,walletOrigin,parsePositionLink} from './requests.js'
// Two fixed Model 2 formats. Plain account codes retain their original 5-M
// geometry. Payment links use 10-M with a 16-bit length and five RS blocks.
const valid = value => typeof value === 'string' && /^kc[0-9a-f]{64}$/.test(value)
const payment = value => typeof value === 'string' && value.startsWith(walletOrigin) && (!!parseRequest(value)||!!parsePositionLink(value))
const quiet = 4
const account = {size:37, counts:[43,43], checks:24, countBits:8}
const request = {size:57, counts:[43,43,43,43,44], checks:26, countBits:16}

// Arithmetic is in GF(256) with primitive polynomial x^8+x^4+x^3+x^2+1.
function multiply(a, b) {
  let out = 0
  while (b) {
    if (b & 1) out ^= a
    b >>= 1
    a = (a << 1) ^ (a & 128 ? 0x11d : 0)
  }
  return out
}

function block(data,checks) {
  const divisor = [1]
  let root = 1
  for (let i = 0; i < checks; i++) {
    divisor.push(0)
    for (let j = divisor.length - 1; j > 0; j--) divisor[j] ^= multiply(divisor[j - 1], root)
    root = multiply(root, 2)
  }
  const work = [...data, ...Array(checks).fill(0)]
  for (let i = 0; i < data.length; i++) {
    const lead = work[i]
    for (let j = 0; j < divisor.length; j++) work[i + j] ^= multiply(lead, divisor[j])
  }
  return data.concat(work.slice(data.length))
}

function encode(text,{counts,checks,countBits}) {
  const length = text.length.toString(2).padStart(countBits, '0')
  const bits = '0100' + length + [...text].map(c =>
    c.charCodeAt(0).toString(2).padStart(8, '0')).join('') + '0000'
  const data = bits.match(/.{8}/g).map(s => parseInt(s, 2))
  const capacity = counts.reduce((a,b) => a+b,0)
  if (data.length > capacity) throw new TypeError('QR capacity')
  let pad = 0
  while (data.length < capacity) data.push(pad++ % 2 ? 0x11 : 0xec)
  const blocks = counts.map(n=>block(data.splice(0,n),checks))
  const out=[]
  for(let i=0;i<Math.max(...counts);i++)
    counts.forEach((n,j)=>{if(i<n)out.push(blocks[j][i])})
  for(let i=0;i<checks;i++)counts.forEach((n,j)=>out.push(blocks[j][n+i]))
  return out
}

const masks = [
  (x, y) => (x + y) % 2,
  (x, y) => y % 2,
  (x, y) => x % 3,
  (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2,
  (x, y) => x * y % 2 + x * y % 3,
  (x, y) => (x * y % 2 + x * y % 3) % 2,
  (x, y) => ((x + y) % 2 + x * y % 3) % 2
]
// BCH-protected format words for error correction level M, masks 0 through 7.
const format = [0x5412, 0x5125, 0x5e7c, 0x5b4b, 0x45f9, 0x40ce, 0x4f97, 0x4aa0]
function matrix(bytes, mask, size) {
  const rows = Array.from({length: size}, () => Array(size).fill(null))
  for (let i = 0; i < size; i++) rows[6][i] = rows[i][6] = 1 - i % 2
  const patterns=[[3,3,4],[size-4,3,4],[3,size-4,4]]
  if(size===37)patterns.push([30,30,2])
  else {
    for(const x of [6,28,50])for(const y of [6,28,50]){
      if((x===6&&y!==28)||(y===6&&x!==28))continue
      patterns.push([x,y,2])
    }
    for(let i=0;i<18;i++){
      const x=size-11+i%3,y=Math.floor(i/3)
      rows[x][y]=rows[y][x]=(0xa4d3>>i)&1
    }
  }
  for (const [cx, cy, radius] of patterns) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx, y = cy + dy
        if (x < 0 || y < 0 || x >= size || y >= size) continue
        const d = Math.max(Math.abs(dx), Math.abs(dy))
        rows[y][x] = Number(radius === 4 ? d !== 2 && d !== 4 : d !== 1)
      }
    }
  }
  for (let i = 0; i < 15; i++) {
    const bit = (format[mask] >> i) & 1
    const vertical = i < 6 ? i : i < 8 ? i + 1 : size - 15 + i
    const horizontal = i < 8 ? size - 1 - i : i === 8 ? 7 : 14 - i
    rows[vertical][8] = rows[8][horizontal] = bit
  }
  rows[size - 8][8] = 1

  // Place interleaved bits in alternating double columns, skipping fixed
  // modules and the timing column. Unused remainder bits are zero.
  let index = 0, up = true
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--
    for (let j = 0; j < size; j++) {
      const y = up ? size - 1 - j : j
      for (const x of [right, right - 1]) {
        if (rows[y][x] !== null) continue
        const bit = ((bytes[index >> 3] ?? 0) >> (7 - index % 8)) & 1
        rows[y][x] = bit ^ Number(masks[mask](x, y) === 0)
        index++
      }
    }
    up = !up
  }
  return rows
}

function penalty(rows) {
  const size=rows.length
  let points = 0, dark = 0
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const bit = rows[y][x]
      dark += bit
      if (x && y && bit === rows[y][x - 1] && bit === rows[y - 1][x] && bit === rows[y - 1][x - 1]) points += 3
    }
    for (const line of [rows[y], rows.map(row => row[y])]) {
      let run = 1
      for (let i = 1; i < size; i++) {
        run = line[i] === line[i - 1] ? run + 1 : 1
        if (run >= 5) points += run === 5 ? 3 : 1
      }
      const pattern = '0000' + line.join('') + '0000'
      points += 40 * (pattern.match(/(?=00001011101|10111010000)/g)?.length ?? 0)
    }
  }
  return points + 10 * Math.floor(Math.abs(20 * dark / (size * size) - 10))
}

export function qr(address) {
  if (!valid(address)) throw new TypeError('Invalid Kiwi address')
  return render(address,account)
}
export function requestQR(url){
  if(!payment(url))throw new TypeError('Invalid request')
  return render(url,request)
}
function render(address,geometry){
  const {size}=geometry,side=size+2*quiet
  const bytes = encode(address,geometry)
  let best, lowest = Infinity
  for (let mask = 0; mask < masks.length; mask++) {
    const rows = matrix(bytes, mask, size), score = penalty(rows)
    if (score < lowest) {
      best = rows
      lowest = score
    }
  }
  // Serialize only numeric geometry. No payload, attributes or markup from
  // the caller are interpolated into the SVG.
  let path = ''
  for (const [y, row] of best.entries()) {
    for (let x = 0; x < size;) {
      if (!row[x]) { x++; continue }
      const start = x
      while (row[x]) x++
      path += `M${start + quiet} ${y + quiet}h${x - start}v1H${start + quiet}z`
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="QR" width="270" height="270" viewBox="0 0 ${side} ${side}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="${path}"/></svg>`
}

// Invoke only from a scan button. Abort the signal when closing the camera.
// An outstanding permission prompt can resolve after the scanner was closed.
export async function scan(video, signal) {
  const Detector = globalThis.BarcodeDetector
  const devices = globalThis.navigator?.mediaDevices
  const abortError = () => new DOMException('Scan cancelled', 'AbortError')
  const unsupported = () => new DOMException('QR scanning unavailable', 'NotSupportedError')
  if (signal?.aborted) throw abortError()
  if (!Detector || !devices?.getUserMedia) throw unsupported()
  if (Detector.getSupportedFormats && !(await Detector.getSupportedFormats()).includes('qr_code')) throw unsupported()
  if (signal?.aborted) throw abortError()
  const detector = new Detector({formats: ['qr_code']})
  return new Promise((resolve, reject) => {
    let stream, timer, closed = false
    const stop = media => media.getTracks().forEach(track => track.stop())
    const abort = () => finish(abortError())
    function finish(error, address) {
      if (closed) return
      closed = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      globalThis.removeEventListener?.('pagehide', abort)
      if (stream) {
        stop(stream)
        if (video.srcObject === stream) video.srcObject = null
      }
      if (error) reject(error)
      else resolve(address)
    }
    async function read() {
      if (closed) return
      try {
        const results = await detector.detect(video)
        if (closed) return
        const addresses = new Set(results.map(r => r.rawValue).filter(value=>valid(value)||payment(value)))
        if (addresses.size === 1) return finish(null, [...addresses][0])
        timer = setTimeout(read, 140)
      } catch (error) {
        finish(error)
      }
    }
    async function start() {
      const media = await devices.getUserMedia({video:{facingMode:{ideal:'environment'}}, audio:false})
      if (closed) return stop(media)
      stream = media
      for (const track of media.getTracks()) track.addEventListener?.('ended', abort, {once:true})
      video.muted = true
      video.playsInline = true
      video.srcObject = stream
      await video.play()
      await read()
    }
    signal?.addEventListener('abort', abort, {once:true})
    globalThis.addEventListener?.('pagehide', abort, {once:true})
    start().catch(error => finish(error))
  })
}
