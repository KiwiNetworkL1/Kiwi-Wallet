import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {qr, scan} from '../dist/v24/qr.js'

const address = 'kc' + 'a4'.repeat(32)
const digest = value => createHash('sha256').update(value).digest('hex')

test('invalid input cannot introduce markup, URLs, other networks or extra payload', () => {
  for (const bad of [null, 1, [], [address], {toString: () => address}, new String(address),
    '', 'kc:treasury', address.slice(1), address.slice(0, -1), address + '0', address + '\n',
    address.toUpperCase(), 'kc' + 'A'.repeat(64), ' ' + address, address + '?amount=1',
    'kiwi:' + address, '<svg onload="alert(1)">', 'kc' + '../.'.repeat(16)]) {
    assert.throws(() => qr(bad), TypeError)
  }
})

test('fixed byte-mode version 5-M symbols match independent QR encoder vectors', () => {
  // SHA-256 of row-major 0/1 strings from the independent qrcode-terminal
  // encoder in npm, with the indicated mask applied to the same plain text.
  const vectors = [
    [0, 6, 'caaf6bbf996a496e8721d0085865a04589819705941d845566977701dde9bf1a'],
    [1, 2, '95b0a913436a8fe1f278c751c69f90c28604e2e88e61b2201b34ce37bdc1e662'],
    [2, 4, '9f4404447ef39ffcb7e6814dd153178750705309784e872cfd02ef1fba5bbcb0'],
    [24, 7, 'db3c7a5f43ce2e2b27659fa5f75462d0e9be3682c65d7de5e21b64ce8ec4f2e3'],
    [31, 5, 'd1b2d13e55f2c988c3d970d19adc67fd97c3cf2ba0d99399b314beff3131d27a'],
    [75, 3, '20fe782498cec2c9778f56c742d17f7409b783b7ed2876efae96439cb6cf1e78']
  ]
  for (const [seed, mask, reference] of vectors) {
    const input = 'kc' + digest('sample-' + seed)
    const svg = qr(input)
    assert.equal(qr(input), svg)
    assert(!svg.includes(input))
    assert(!/href|onload|script|foreignObject|style/i.test(svg))
    assert.match(svg, /viewBox="0 0 45 45"/)
    const rows = Array.from({length:37}, () => Array(37).fill(0))
    const path = svg.match(/<path fill="#000" d="([^"]+)"\/>/)[1]
    let parsed = ''
    for (const [step, left, top, length, end] of path.matchAll(/M(\d+) (\d+)h(\d+)v1H(\d+)z/g)) {
      parsed += step
      assert.equal(left, end)
      const x = Number(left) - 4, y = Number(top) - 4
      assert(y >= 0 && y < 37 && x >= 0 && x + Number(length) <= 37)
      rows[y].fill(1, x, x + Number(length))
    }
    assert.equal(parsed, path)
    assert.equal(digest(rows.flat().join('')), reference, 'mask ' + mask)
  }
})

function mockCamera(t, {formats, detect, getMedia, play} = {}) {
  const local = {requested:0, stopped:0, attempts:0}
  const track = {stop(){local.stopped++}}
  const stream = {getTracks:() => [track]}
  const video = {srcObject:null, play:play || (async () => {})}
  class Detector {
    static async getSupportedFormats(){return formats || ['qr_code']}
    constructor(options){assert.deepEqual(options.formats, ['qr_code'])}
    async detect(el) {
      assert.equal(el, video)
      assert.equal(el.srcObject, stream)
      assert(el.muted && el.playsInline)
      local.attempts++
      return (await detect(local.attempts)).map(rawValue => ({rawValue}))
    }
  }
  const mediaDevices = {async getUserMedia(options) {
    local.requested++
    assert.equal(options.audio, false)
    assert.equal(options.video.facingMode.ideal, 'environment')
    if (getMedia) await getMedia()
    return stream
  }}
  for (const [key, value] of [['navigator', {mediaDevices}], ['BarcodeDetector', Detector]]) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, {value, configurable:true})
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key])
  }
  return {video, local}
}

test('unavailable scanner and already cancelled signal never open the camera', async t => {
  const {video, local} = mockCamera(t, {formats:['ean_8']})
  await assert.rejects(scan(video), {name:'NotSupportedError'})
  await assert.rejects(scan(video, AbortSignal.abort()), {name:'AbortError'})
  assert.equal(local.requested, 0)
})

test('camera ignores URI payloads and multiple addresses, closes after one clear address', async t => {
  const {video, local} = mockCamera(t, {detect: count => [
    ['kiwi:' + address, address + ' ', 'kc:treasury'],
    [address, 'kc' + '0'.repeat(64)],
    [address, address]
  ][count-1]})
  assert.equal(local.requested, 0)
  assert.equal(await scan(video), address)
  assert.deepEqual(local, {requested:1, stopped:1, attempts:3})
  assert.equal(video.srcObject, null)
})

test('camera closes even when permission resolves after cancellation', async t => {
  const permission = Promise.withResolvers()
  const started = Promise.withResolvers()
  const {video, local} = mockCamera(t, {getMedia:() => {started.resolve(); return permission.promise}})
  const controller = new AbortController()
  const result = scan(video, controller.signal)
  await started.promise
  controller.abort()
  await assert.rejects(result, {name:'AbortError'})
  permission.resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(local, {requested:1, stopped:1, attempts:0})
  assert.equal(video.srcObject, null)
})

test('cancellation while detecting stops all camera tracks immediately', async t => {
  const pending = Promise.withResolvers()
  const started = Promise.withResolvers()
  const {video, local} = mockCamera(t, {detect:() => {started.resolve(); return pending.promise}})
  const controller = new AbortController()
  const result = scan(video, controller.signal)
  await started.promise
  controller.abort()
  assert.equal(local.stopped, 1)
  assert.equal(video.srcObject, null)
  pending.resolve([address])
  await assert.rejects(result, {name:'AbortError'})
})

for (const stage of ['getMedia', 'play', 'detect']) {
  test('camera releases resources on ' + stage + ' failure', async t => {
    const denied = new DOMException('Denied', 'NotAllowedError')
    const {video, local} = mockCamera(t, {[stage]:async () => { throw denied }})
    await assert.rejects(scan(video), {name:'NotAllowedError'})
    assert.equal(local.stopped, stage === 'getMedia' ? 0 : 1)
    assert.equal(video.srcObject, null)
  })
}
