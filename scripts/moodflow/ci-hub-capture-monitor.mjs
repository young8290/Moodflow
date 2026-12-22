// Exercise the monitor capture path only on the disposable Windows desktop.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

export async function verifyCaptureMonitor({ capture, native, testDir, evaluate, passed }) {
  assert.equal(process.env.GITHUB_ACTIONS, 'true')
  const { monitors } = await capture('targets')
  assert(monitors.length > 0, 'The native worker did not enumerate a monitor')
  const { index, left, top, width, height } = monitors[0]
  assert([index, left, top, width, height].every(Number.isSafeInteger))
  assert(width >= 440 && height >= 320, 'The monitor is too small for the synthetic fixture')

  const script = String.raw`
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms,System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public sealed class MoodflowMonitorFixture : Form {
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] private static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int width, int height, uint flags);
    [DllImport("user32.dll")] private static extern IntPtr GetDC(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern int ReleaseDC(IntPtr hwnd, IntPtr dc);
    [DllImport("gdi32.dll")] private static extern uint GetPixel(IntPtr dc, int x, int y);
    [DllImport("dwmapi.dll")] public static extern int DwmFlush();

    public MoodflowMonitorFixture(int left, int top) {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        Bounds = new Rectangle(left, top, 400, 280);
        TopMost = true;
        ShowInTaskbar = false;
        Text = "Moodflow synthetic monitor fixture";
    }

    protected override void OnShown(EventArgs args) {
        base.OnShown(args);
        Activate();
        const uint keepBoundsAndShow = 0x43; // SWP_NOSIZE | SWP_NOMOVE | SWP_SHOWWINDOW
        SetWindowPos(Handle, new IntPtr(-1), 0, 0, 0, 0, keepBoundsAndShow);
        Refresh();
        Rect rect;
        if (!GetWindowRect(Handle, out rect) || DwmFlush() != 0) {
            throw new InvalidOperationException("Unable to establish the fixture bounds");
        }
        var check = new Timer { Interval = 100 };
        check.Tick += delegate {
            var dc = GetDC(IntPtr.Zero);
            if (dc == IntPtr.Zero) return;
            bool painted;
            try {
                painted = GetPixel(dc, rect.Left + 199, rect.Top + 139) == 0x00800000
                    && GetPixel(dc, rect.Left + 200, rect.Top + 139) == 0x0000A5FF
                    && GetPixel(dc, rect.Left + 199, rect.Top + 140) == 0x00808000
                    && GetPixel(dc, rect.Left + 200, rect.Top + 140) == 0x00FF00FF;
            } finally { ReleaseDC(IntPtr.Zero, dc); }
            if (!painted) return;
            check.Dispose();
            Console.WriteLine("READY {0} {1} {2} {3}", rect.Left, rect.Top, rect.Right, rect.Bottom);
        };
        check.Start();
    }

    protected override void OnPaint(PaintEventArgs args) {
        args.Graphics.Clear(Color.Navy);
        args.Graphics.FillRectangle(Brushes.Orange, 200, 0, 200, 140);
        args.Graphics.FillRectangle(Brushes.Teal, 0, 140, 200, 140);
        args.Graphics.FillRectangle(Brushes.Fuchsia, 200, 140, 200, 140);
    }
}
'@
$context=[MoodflowMonitorFixture]::SetThreadDpiAwarenessContext([IntPtr]::new(-4))
if ($context -eq [IntPtr]::Zero) { throw 'Per-monitor DPI awareness unavailable.' }
$form=[MoodflowMonitorFixture]::new(${left + 20},${top + 20})
try { $form.ShowDialog() | Out-Null } finally {
    $form.Dispose()
    [MoodflowMonitorFixture]::SetThreadDpiAwarenessContext($context) | Out-Null
}
`
  const args = ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')]
  const child = spawn('powershell.exe', args, { windowsHide: false, stdio: ['ignore', 'pipe', 'pipe'] })
  const closed = new Promise((resolve) => child.once('close', resolve))
  let output = ''
  let diagnostics = ''
  child.stdout.on('data', (data) => { output = (output + data).slice(-200) })
  child.stderr.on('data', (data) => { diagnostics = (diagnostics + data).slice(-700) })
  child.on('error', (error) => { diagnostics = error.message })

  const ready = () => /READY (-?\d+) (-?\d+) (-?\d+) (-?\d+)\r?\n/.exec(output)
  try {
    const deadline = Date.now() + 25000
    while (!ready() && Date.now() < deadline && child.exitCode === null) await delay(150)
    const match = ready()
    assert(match, `Synthetic monitor fixture did not open: ${diagnostics}`)
    assert.deepEqual(match.slice(1).map(Number), [left + 20, top + 20, left + 420, top + 300])

    const target = { kind: 'monitor', index }
    const crop = { x: 171, y: 113, width: 110, height: 101 }
    const { asset } = await capture('start', { request: { operation: 'screenshot', target, crop } })
    assert.deepEqual([asset.extension, asset.width, asset.height], ['png', crop.width, crop.height])
    const file = path.join(testDir, 'synthetic-monitor-region.png')
    assert((await capture('export', { id: asset.id, path: file })).exported)
    const bytes = await readFile(file)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256)
    const png = JSON.stringify(`data:image/png;base64,${bytes.toString('base64')}`)
    const pixels = await evaluate(`(async()=>{
      const image=new Image(); image.src=${png}; await image.decode();
      const canvas=new OffscreenCanvas(image.naturalWidth,image.naturalHeight); const ctx=canvas.getContext('2d');
      ctx.drawImage(image,0,0);
      return [[48,46],[49,46],[48,47],[49,47]].map(([x,y])=>Array.from(ctx.getImageData(x,y,1,1).data));
    })()`)
    assert.deepEqual(pixels, [[0, 0, 128, 255], [255, 165, 0, 255], [0, 128, 128, 255], [255, 0, 255, 255]])
    await passed('capture-monitor-region-uses-exact-physical-pixel-offsets')

    const before = (await capture('list')).assets.map(({ id }) => id)
    const invalid = { ...crop, x: width - crop.width + 1 }
    const rejected = await native('capture_request', 'start', { request: { operation: 'screenshot', target, crop: invalid } })
    assert.equal(rejected.ok, false, 'A region beyond the selected monitor was accepted')
    assert.deepEqual((await capture('list')).assets.map(({ id }) => id), before)
    await passed('capture-monitor-rejects-out-of-bounds-without-publishing')
  } finally {
    child.kill()
    await closed
  }
}
