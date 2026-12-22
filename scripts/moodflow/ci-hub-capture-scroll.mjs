// Capture only windows started by this test on the disposable Actions desktop.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const scrollWindow = String.raw`
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Windows.Forms;

public sealed class MoodflowScrollFixture : Form {
    private int offset;
    public MoodflowScrollFixture() {
        FormBorderStyle = FormBorderStyle.None;
        ClientSize = new Size(400, 300);
        StartPosition = FormStartPosition.CenterScreen;
        Text = "Moodflow synthetic scrolling page";
        TopMost = true;
        DoubleBuffered = true;
    }
    protected override void OnShown(EventArgs args) {
        base.OnShown(args);
        Activate();
        Cursor.Position = PointToScreen(new Point(12, 12));
        Refresh();
        Console.WriteLine("READY " + Handle.ToInt64());
    }
    protected override void OnMouseWheel(MouseEventArgs args) {
        if (args.Delta < 0) {
            offset = Math.Min(288, offset + 96);
            Refresh();
        }
        base.OnMouseWheel(args);
    }
    protected override void OnPaint(PaintEventArgs args) {
        base.OnPaint(args);
        for (var row = 0; row < ClientSize.Height; row++) {
            var y = row + offset;
            using (var pen = new Pen(Color.FromArgb((y * 11 + 17) % 256, (y * 7 + 31) % 256, (y * 19 + 53) % 256))) {
                args.Graphics.DrawLine(pen, 0, row, ClientSize.Width - 1, row);
            }
        }
    }
}
'@
$form=[MoodflowScrollFixture]::new()
try { $form.ShowDialog() | Out-Null } finally { $form.Dispose() }
`

export async function verifyCaptureScroll({ capture, native, target, testDir, evaluate, passed, wait, fixture }) {
  const args = ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(scrollWindow, 'utf16le').toString('base64')]
  const child = spawn('powershell.exe', args, { windowsHide: false, stdio: ['ignore', 'pipe', 'pipe'] })
  const closed = new Promise((resolve) => child.once('close', resolve))
  let ready = ''
  let diagnostics = ''
  child.stdout.on('data', (data) => { ready = (ready + data).slice(-100) })
  child.stderr.on('data', (data) => { diagnostics = (diagnostics + data).slice(-500) })
  child.on('error', (error) => { diagnostics = String(error.message).slice(0, 500) })
  try {
    const timeout = Date.now() + 25000
    while (!/READY \d+/.test(ready) && Date.now() < timeout) {
      assert.equal(child.exitCode, null, `Synthetic scroll window exited: ${diagnostics}`)
      await delay(150)
    }
    const hwnd = Number(/READY (\d+)/.exec(ready)?.[1])
    assert(Number.isSafeInteger(hwnd) && hwnd > 0, `Synthetic scroll window did not open: ${diagnostics}`)
    const scrollTarget = { kind: 'window', hwnd, pid: child.pid }
    const crop = { x: 16, y: 16, width: 320, height: 240 }
    const { asset } = await capture('start', { request: { operation: 'scroll', target: scrollTarget, crop } })
    assert.equal(asset.extension, 'png')
    assert.deepEqual([asset.width, asset.height], [320, 528])
    const file = path.join(testDir, 'synthetic-scroll.png')
    assert((await capture('export', { id: asset.id, path: file })).exported)
    const bytes = await readFile(file)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256)
    const png = JSON.stringify(`data:image/png;base64,${bytes.toString('base64')}`)
    const rows = [0, 95, 96, 239, 240, 335, 336, 431, 432, 527]
    const sampled = await evaluate(`(async()=>{
      const image=new Image(); image.src=${png}; await image.decode();
      const bitmap=await createImageBitmap(image);
      const canvas=new OffscreenCanvas(bitmap.width,bitmap.height); const context=canvas.getContext('2d');
      context.drawImage(bitmap,0,0); bitmap.close();
      return ${JSON.stringify(rows)}.map(y=>Array.from(context.getImageData(160,y,1,1).data));
    })()`)
    const expected = rows.map((row) => {
      const y = row + crop.y
      return [(y * 11 + 17) % 256, (y * 7 + 31) % 256, (y * 19 + 53) % 256, 255]
    })
    assert.deepEqual(sampled, expected, 'Scroll PNG duplicated or skipped source rows')
    await passed('capture-scroll-stitches-overlapping-native-window-rows')
  } finally {
    child.kill()
    await closed
  }

  const before = (await capture('list')).assets.map((item) => item.id)
  const recording = native('capture_request', 'start', { request: { operation: 'record', target, seconds: 10, gif: true } })
  try {
    const storage = path.join(fixture, 'bin', 'localdata', 'hub', 'capture')
    const deadline = Date.now() + 7000
    let writing = false
    while (!writing && Date.now() < deadline) {
      for (const name of await readdir(storage)) {
        if (!name.startsWith('capture-work-')) continue
        const partial = await stat(path.join(storage, name, 'output.gif')).catch((error) => {
          if (error.code !== 'ENOENT') throw error
          return null
        })
        writing ||= partial?.size > 1000
      }
      if (!writing) await delay(100)
    }
    assert(writing, 'The native recorder did not start writing GIF frames')
    assert((await capture('stop')).stopped)
    const result = await recording
    assert(result.ok, `Graceful stop returned ${result.code}`)
    const { asset } = result.value
    assert(asset.duration_ms > 0 && asset.duration_ms < 9000, 'Recording did not stop ahead of its configured timeout')
    const after = (await capture('list')).assets.map((item) => item.id)
    assert.deepEqual(after.filter((id) => !before.includes(id)), [asset.id])
    const file = path.join(testDir, 'stopped.gif')
    assert((await capture('export', { id: asset.id, path: file })).exported)
    const bytes = await readFile(file)
    assert.equal(bytes.toString('ascii', 0, 6), 'GIF89a')
    assert.equal(bytes.at(-1), 0x3b)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256)
    await passed('capture-graceful-stop-finalizes-and-publishes-shortened-recording')
  } finally {
    const status = await capture('status')
    if (status.running) {
      await capture('abort')
      await wait(`window.__TAURI_INTERNALS__.invoke('capture_request',{method:'status',payload:'{}'}).then(JSON.parse).then(value=>!value.running)`, 'Recorder did not exit after cleanup')
    }
  }
}
