// The caller runs only on a disposable Windows CI desktop with fresh Moodflow data.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
async function useClipboard(script) {
  const code = `$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Windows.Forms; ${script}`
  const encoded = Buffer.from(code, 'utf16le').toString('base64')
  const args = ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded]
  const result = await execFileAsync('powershell.exe', args, { windowsHide: true, timeout: 8000 })
  return result.stdout.trim()
}

export async function verifyClipboard({ call, page, passed, click, input, wait }) {
  const ordinary = 'Moodflow CI synthetic clipboard text 4837'
  const link = 'https://example.invalid/moodflow-fixture'
  const ime = (method, payload) => call('ime_tools', method, payload)
  const stage = async (text) => {
    await useClipboard(`[Windows.Forms.Clipboard]::SetText('${text}')`)
    const payload = JSON.stringify({ method: 'clipboard.list', payload: '{}' })
    await wait(`window.__TAURI_INTERNALS__.invoke('ime_tools',${payload}).then(JSON.parse).then(value=>value.entries.some(item=>item.text===${JSON.stringify(text)}))`, 'Windows clipboard update did not reach the input core')
  }

  await page(10, '.clipboard')
  try {
    await stage(ordinary)
    await stage(link)
    const entries = (await ime('clipboard.list')).entries
    const plain = entries.find((item) => item.text === ordinary)
    const url = entries.find((item) => item.text === link)
    assert(plain && plain.kind === 'text' && url && url.kind === 'link')
    assert.equal(entries.filter((item) => item.text === ordinary).length, 1)
    await passed('clipboard-packaged-windows-listener-records-text-and-links')

    await click('.clipboard > .actions button:first-of-type')
    await input('.clipboard input[type=search]', '4837')
    await wait(`document.querySelectorAll('.clipboard aside button').length===1 && document.querySelector('.clipboard aside button').textContent.includes('4837')`, 'Native history did not render or filter')
    await click('.clipboard aside button')
    await click('.clipboard article .actions button:nth-child(3)')
    await wait(`Boolean(document.querySelector('.clipboard aside button small'))`, 'Pin did not appear in Windows clipboard history')
    assert((await ime('clipboard.action', { action: 'copy', id: plain.id })).changed)
    assert.equal(await useClipboard(`[Windows.Forms.Clipboard]::GetText()`), ordinary)
    assert((await ime('clipboard.action', { action: 'stage', id: plain.id })).changed)
    assert((await ime('buffer.read')).text.includes(ordinary))
    assert((await ime('clipboard.action', { action: 'clear' })).changed)
    const remaining = (await ime('clipboard.list')).entries
    assert(remaining.some((item) => item.id === plain.id && item.pinned))
    assert(!remaining.some((item) => item.id === url.id), 'Clear retained an unpinned entry')
    assert((await ime('clipboard.action', { action: 'remove', id: plain.id })).changed)
    assert(!(await ime('clipboard.list')).entries.some((item) => item.id === plain.id))
    await passed('clipboard-search-pin-copy-buffer-clear-and-remove')
  } finally {
    await useClipboard(`[Windows.Forms.Clipboard]::Clear()`)
  }
}
