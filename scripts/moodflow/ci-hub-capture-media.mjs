// The capture fixture paints a fixed QR carrying only the UTF-8 test phrase below.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

const qrText = 'Moodflow synthetic QR 123'
export const qrRows = [
  '1111111000100110001111111',
  '1000001010100100101000001',
  '1011101010101011001011101',
  '1011101011000111101011101',
  '1011101001101000101011101',
  '1000001001111000001000001',
  '1111111010101010101111111',
  '0000000011110000100000000',
  '1000001010100011111001110',
  '0111110111100001010111000',
  '0111111011001001101000111',
  '0011010111001010110001010',
  '1000111111111101101101000',
  '1010010000100011110001000',
  '1001011011011101000111011',
  '1011000100110010111111111',
  '1000101101011100111111110',
  '0000000010101000100011001',
  '1111111000010110101011001',
  '1000001001011001100011011',
  '1011101000100101111111100',
  '1011101000011000111101011',
  '1011101001101000000101001',
  '1000001001011011110111001',
  '1111111010010010110001001',
]

export async function verifyCaptureMedia({ capture, native, target, testDir, evaluate, passed, click, wait, command, asset }) {
  const { codes } = await capture('qr', { id: asset.id })
  assert.deepEqual(codes, [qrText])
  await passed('capture-window-qr-decoded-by-native-helper')

  const before = (await capture('list')).assets.map((item) => item.id)
  const aborted = native('capture_request', 'start', { request: { operation: 'record', target, seconds: 10 } })
  try {
    await wait(`window.__TAURI_INTERNALS__.invoke('capture_request',{method:'status',payload:'{}'}).then(JSON.parse).then(value=>value.running)`, 'Recording did not enter the running state')
    assert((await capture('abort')).stopped)
  } finally {
    await capture('abort')
  }
  const cancelled = await aborted
  assert(!cancelled.ok && ['capture.cancelled', 'capture.privacy'].includes(cancelled.code), `Abort returned ${cancelled.code ?? 'success'}`)
  assert.deepEqual((await capture('list')).assets.map((item) => item.id), before)
  await passed('capture-abort-leaves-no-published-asset')

  const crop = { x: 4, y: 4, width: 320, height: 240 }
  for (const extension of ['mp4', 'gif']) {
    const delay = extension === 'mp4' ? 700 : 0
    const start = performance.now()
    const { asset: media } = await capture('start', { request: { operation: 'record', target, crop, seconds: 1, delay_ms: delay, gif: extension === 'gif' } })
    assert.equal(media.extension, extension)
    if (delay) assert(performance.now() - start >= delay + 900, 'Delayed capture did not wait before recording')
    assert(media.duration_ms >= 900)
    assert.deepEqual([media.width, media.height], [crop.width, crop.height])
    const file = path.join(testDir, `recording.${extension}`)
    assert((await capture('export', { id: media.id, path: file })).exported)
    const bytes = await readFile(file)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), media.sha256)
    assert.equal(bytes.length, media.bytes)
    assert(bytes.length > 1000)
    if (extension === 'mp4') {
      assert.equal(bytes.toString('ascii', 4, 8), 'ftyp')
      for (const box of ['moov', 'mdat', 'avc1']) assert(bytes.includes(Buffer.from(box)), `MP4 missing ${box}`)
    } else {
      assert.equal(bytes.toString('ascii', 0, 6), 'GIF89a')
      assert.equal(bytes.readUInt16LE(6), crop.width)
      assert.equal(bytes.readUInt16LE(8), crop.height)
      assert.equal(bytes.at(-1), 0x3b)
    }
    await passed(`capture-packaged-${extension}-cropped-recording-and-export`)
  }

  // Take the source from the fixture's HWND entry and exercise the actual editor.
  await click('.capture fieldset > button:first-of-type')
  const source = `window:${target.hwnd}:${target.pid}`
  await wait(`Array.from(document.querySelectorAll('.capture fieldset select:first-of-type option')).some(option=>option.value===${JSON.stringify(source)})`, 'Synthetic source did not appear in Windows capture UI')
  await evaluate(`(() => { const select=document.querySelector('.capture fieldset select'); select.value=${JSON.stringify(source)}; select.dispatchEvent(new Event('change',{bubbles:true})); })()`)
  await click('.capture fieldset .actions button:first-child')
  await wait(`document.querySelector('.capture .editor img')?.naturalWidth > 0`, 'Captured image did not load in the packaged editor')
  const currentSvg = '.capture .editor .picture svg'
  async function drag(start, end) {
    const selector = JSON.stringify(currentSvg)
    await evaluate(`document.querySelector(${selector}).scrollIntoView({block:'center',behavior:'instant'})`)
    const rectangle = await evaluate(`document.querySelector(${selector}).getBoundingClientRect().toJSON()`)
    assert(rectangle.width >= 50 && rectangle.height >= 50, 'Capture canvas too small for the pointer fixture')
    const point = (fraction) => ({ x: rectangle.x + rectangle.width * fraction, y: rectangle.y + rectangle.height * fraction })
    const origin = point(start)
    await wait(`document.elementFromPoint(${origin.x},${origin.y})?.closest(${selector})`, 'Capture pointer must hit the visible editor')
    await command('Input.dispatchMouseEvent', { type: 'mousePressed', ...point(start), button: 'left', buttons: 1, clickCount: 1 })
    await command('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point(end), button: 'left', buttons: 1 })
    await command('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point(end), button: 'left', buttons: 0, clickCount: 1 })
  }
  await drag(0.2, 0.6)
  const cropButton = '.capture .editor > .controls:last-child button:first-child'
  await click(cropButton)
  await wait(`document.querySelector('.capture .editor img')?.naturalWidth > 0 && document.querySelector('.capture .editor img').naturalWidth < ${asset.width}`, 'Editor did not replace the screenshot with a cropped asset')
  const { assets } = await capture('list')
  const croppedWidth = await evaluate(`document.querySelector('.capture .editor img').naturalWidth`)
  const croppedHeight = await evaluate(`document.querySelector('.capture .editor img').naturalHeight`)
  assert(croppedWidth < asset.width && croppedHeight < asset.height)
  const edited = assets.find((item) => item.width === croppedWidth && item.height === croppedHeight)
  assert(edited && edited.extension === 'png')
  await passed('capture-editor-pointer-crop-produces-a-new-native-asset')

  await wait(`!document.querySelector('.capture fieldset')?.disabled && !document.querySelector('.capture .editor select')?.disabled`, 'Crop editor stayed busy after publishing the cropped image')
  await evaluate(`(() => { const select=document.querySelector('.capture .editor select'); select.value='rectangle'; select.dispatchEvent(new Event('change',{bubbles:true})); })()`)
  await drag(0.25, 0.65)
  await click('.capture .editor > .controls:last-child button:last-child')
  const existing = new Set(assets.map((item) => item.id))
  await wait(`window.__TAURI_INTERNALS__.invoke('capture_request',{method:'list',payload:'{}'}).then(JSON.parse).then(value=>value.assets.some(item=>!${JSON.stringify([...existing])}.includes(item.id)))`, 'Editor did not publish the marked PNG')
  const marked = (await capture('list')).assets.find((item) => !existing.has(item.id))
  assert(marked && marked.sha256 !== edited.sha256)
  assert.deepEqual([marked.width, marked.height], [croppedWidth, croppedHeight])
  await passed('capture-editor-rectangle-mark-is-persisted-in-a-new-png')

  try {
    assert((await capture('pin', { id: edited.id })).pinned)
    await waitPin(edited.id, true)
    const blocked = await native('capture_request', 'remove', { id: edited.id })
    assert(!blocked.ok && blocked.code === 'capture.in_use')
  } finally {
    await capture('unpin', { id: edited.id })
  }
  await waitPin(edited.id, false)
  assert((await capture('remove', { id: edited.id })).removed)
  await passed('capture-pinned-window-protects-asset-until-unpinned')
}

async function waitPin(id, expected) {
  const port = Number(process.argv[2])
  const end = Date.now() + 10000
  do {
    const response = await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(2000) })
    assert(response.ok)
    const targets = await response.json()
    const present = targets.some((item) => item.url?.includes(`/capture-pin/index.html?asset=${id}`))
    if (present === expected) return
    await new Promise((resolve) => setTimeout(resolve, 150))
  } while (Date.now() < end)
  assert.fail(`Pinned capture WebView did not ${expected ? 'open' : 'close'}`)
}
