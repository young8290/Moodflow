// Global keys are sent only on the disposable desktop in the packaged smoke runner.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export async function verifyToolHotkeys({ evaluate, page, passed, wait }) {
  const invoke = (name, args = {}) => evaluate(`window.__TAURI_INTERNALS__.invoke(${JSON.stringify(name)},${JSON.stringify(args)})`)
  const set = (key, value) => invoke('settings_set', { key, value })
  const actions = [
    { action: 'clipboard', pageSelector: '.clipboard', code: 'z' },
    { action: 'capture', pageSelector: '.capture', code: 'x' },
    { action: 'library', pageSelector: '.library', code: 'c' },
    { action: 'ai_tools', pageSelector: '.tool-page', code: 'v' },
  ]
  const initial = await invoke('hotkey_status')
  const baseline = new Map(initial.map((entry) => [entry.action, entry.keys]))
  const status = async (action) => (await invoke('hotkey_status')).find((entry) => entry.action === action)
  const send = async (code) => {
    assert(/^[a-z]$/.test(code))
    const modifier = 0x11
    const shift = 0x10
    const alt = 0x12
    const button = code.toUpperCase().charCodeAt(0)
    const script = `
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class MoodflowHotkeyFixture {
    [DllImport("user32.dll")] public static extern void keybd_event(byte code, byte scan, uint flags, System.UIntPtr extra);
}
'@
try {
    foreach ($code in ${modifier},${shift},${alt},${button}) {
        [MoodflowHotkeyFixture]::keybd_event($code,0,0,[UIntPtr]::Zero)
    }
    Start-Sleep -Milliseconds 80
} finally {
    foreach ($code in ${button},${alt},${shift},${modifier}) {
        [MoodflowHotkeyFixture]::keybd_event($code,0,2,[UIntPtr]::Zero)
    }
}`
    const args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')]
    await execFileAsync('powershell.exe', args, { windowsHide: true, timeout: 10000 })
  }
  try {
    for (const { action, pageSelector, code } of actions) {
      assert(baseline.has(action))
      const value = `ctrl+alt+shift+${code}`
      await set(`hotkey.${action}`, value)
      assert.deepEqual(await status(action), { action, keys: value, conflict: false })
      await page(0, '.d-head')
      await send(code)
      await wait(`document.querySelector(${JSON.stringify(`main.page ${pageSelector}`)})`, `${action} shortcut did not open its dashboard page`)
    }
    await passed('windows-global-hotkeys-open-all-four-packaged-tool-pages')

    const shared = (await status('capture')).keys
    await set('hotkey.library', shared)
    assert.deepEqual(await status('library'), { action: 'library', keys: shared, conflict: true })
    await set('hotkey.capture', '')
    assert.deepEqual(await status('capture'), { action: 'capture', keys: '', conflict: false })
    assert.deepEqual(await status('library'), { action: 'library', keys: shared, conflict: false })
    await page(0, '.d-head')
    await send('x')
    await wait(`document.querySelector('main.page .library')`, 'Re-registration did not transfer the released shortcut')
    await set('hotkey.library', '')
    await page(0, '.d-head')
    await send('x')
    await delay(600)
    assert(await evaluate(`Boolean(document.querySelector('main.page .d-head'))`), 'Cleared global shortcut still navigated')
    await passed('windows-global-hotkeys-report-conflicts-and-unregister-cleared-binding')
  } finally {
    for (const { action } of actions) {
      const key = baseline.get(action)
      if (key !== undefined) await set(`hotkey.${action}`, key)
    }
  }
}
