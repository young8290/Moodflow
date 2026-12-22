// Optional acceptance on a disposable Windows desktop with a default render device.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
const sourceRate = 48000
const frequency = 997
const duration = 3

function toneWav() {
  const frames = sourceRate * 2
  const bytes = Buffer.alloc(44 + 2 * frames)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(sourceRate, 24)
  bytes.writeUInt32LE(2 * sourceRate, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  for (let index = 0; index < frames; index++) {
    const t = index / sourceRate
    bytes.writeInt16LE(Math.round(6500 * Math.sin(2 * Math.PI * frequency * t)), 44 + 2 * index)
  }
  return bytes
}

const winmmBindings = String.raw`
$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -TypeDefinition @'
using System.Runtime.InteropServices;
public static class MoodflowPlayback {
    [DllImport("winmm.dll")] public static extern uint waveOutGetNumDevs();
    [DllImport("winmm.dll", CharSet=CharSet.Unicode)]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static extern bool PlaySound(string file, System.IntPtr module, uint flags);
}
'@
`

const playback = `${winmmBindings}
if ([MoodflowPlayback]::waveOutGetNumDevs() -eq 0) { throw 'Windows reports no audio render device' }
# SND_FILENAME | SND_NODEFAULT | SND_LOOP | SND_ASYNC
if (-not [MoodflowPlayback]::PlaySound($env:MF_CAPTURE_TEST_WAV,[IntPtr]::Zero,0x2000b)) { throw 'Windows rejected playback on the default endpoint' }
[Console]::WriteLine('PLAYING')
try { [Console]::ReadLine() | Out-Null } finally { [MoodflowPlayback]::PlaySound($null,[IntPtr]::Zero,0) | Out-Null }
`

export async function verifyNoAudioDevice({ capture, native, target, fixture, passed }) {
  const probe = `${winmmBindings}[Console]::WriteLine([MoodflowPlayback]::waveOutGetNumDevs())`
  const args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(probe, 'utf16le').toString('base64')]
  const { stdout } = await execFileAsync('powershell.exe', args, { windowsHide: true, timeout: 10000 })
  assert.equal(stdout.trim(), '0', 'The no-device acceptance requires Windows to report zero render devices')
  const before = (await capture('list')).assets.map(({ id }) => id)
  const result = await native('capture_request', 'start', { request: { operation: 'record', target, seconds: duration, audio: true } })
  assert(!result.ok && result.code === 'capture.audio_unavailable', `No-device capture returned ${result.code ?? 'success'}`)
  assert(!(await capture('status')).running)
  const after = (await capture('list')).assets.map(({ id }) => id)
  assert.deepEqual(after, before, 'The no-device attempt must leave the capture index intact')
  const storage = path.join(fixture, 'bin', 'localdata', 'hub', 'capture')
  assert(!(await readdir(storage)).some((name) => name.startsWith('capture-work-')), 'Incomplete audio capture left a working file')
  await passed('capture-reports-unavailable-render-device-without-publishing-an-asset')
}

export async function verifyCaptureAudio({ capture, native, target, testDir, evaluate, passed }) {
  const wav = path.join(testDir, 'loopback-tone.wav')
  await writeFile(wav, toneWav())
  const args = ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(playback, 'utf16le').toString('base64')]
  const renderer = spawn('powershell.exe', args, {
    env: { ...process.env, MF_CAPTURE_TEST_WAV: wav },
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  })
  const closed = new Promise((resolve) => renderer.once('close', resolve))
  let stdout = ''
  let stderr = ''
  renderer.stdout.on('data', (bytes) => { stdout = (stdout + bytes).slice(-80) })
  renderer.stderr.on('data', (bytes) => { stderr = (stderr + bytes).slice(-1200) })
  renderer.on('error', (error) => { stderr = error.message })
  renderer.stdin.on('error', () => {})
  try {
    const deadline = Date.now() + 20000
    while (!stdout.includes('PLAYING') && Date.now() < deadline) {
      assert.equal(renderer.exitCode, null, `Audio fixture exited: ${stderr}`)
      await delay(100)
    }
    assert(stdout.includes('PLAYING'), `Windows did not start synthetic audio playback: ${stderr}`)
    const result = await native('capture_request', 'start', { request: { operation: 'record', target, seconds: duration, audio: true } })
    assert(result.ok, `Real loopback recording returned ${result.code}`)
    const { asset } = result.value
    assert.equal(asset.extension, 'mp4')
    assert(asset.duration_ms >= 2900 && asset.duration_ms < 5500)
    const file = path.join(testDir, 'synthetic-audio.mp4')
    assert((await capture('export', { id: asset.id, path: file })).exported)
    const bytes = await readFile(file)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256)
    // Decode via the shipped WebView2 runtime without playing the recorded audio.
    const summary = await evaluate(`(async()=>{
      const data=Uint8Array.from(atob(${JSON.stringify(bytes.toString('base64'))}), char=>char.charCodeAt(0));
      const audioContext = new OfflineAudioContext(1, 1, ${sourceRate});
      const decoded=await audioContext.decodeAudioData(data.buffer);
      const pcm=decoded.getChannelData(0);
      const segment=${sourceRate}/4;
      const omega=2*Math.PI*${frequency}/${sourceRate};
      const checks=[0.5,1.25,2].map(seconds=>{
        const start=seconds*${sourceRate};
        let real=0, imag=0, energy=0;
        for (let index=0; index<segment; index++) {
          const sample=pcm[start+index];
          real+=sample*Math.cos(omega*index);
          imag+=sample*Math.sin(omega*index);
          energy+=sample*sample;
        }
        return { seconds, rms:Math.sqrt(energy/segment), coherence:2*(real*real+imag*imag)/(energy*segment) };
      });
      return {duration:decoded.duration, checks};
    })()`)
    assert(summary.duration >= 2.2 && summary.duration < 4, 'Decoded audio duration differs from the recording')
    for (const { seconds, rms, coherence } of summary.checks) {
      assert(rms > 0.002 && coherence > 0.65, `Decoded loopback audio lost its fixture tone near ${seconds}s`)
    }
    await passed('capture-wasapi-loopback-contains-the-rendered-tone-throughout-exported-video')
  } finally {
    renderer.stdin.end('\n')
    const cleanup = setTimeout(() => renderer.kill(), 3000)
    try { await closed } finally { clearTimeout(cleanup) }
    if ((await capture('status')).running) await capture('abort')
  }
}
