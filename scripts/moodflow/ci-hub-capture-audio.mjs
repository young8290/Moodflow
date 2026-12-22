// Optional acceptance on a disposable Windows desktop with a default render device.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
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

const playback = String.raw`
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
if ([MoodflowPlayback]::waveOutGetNumDevs() -eq 0) { throw 'Windows reports no audio render device' }
# SND_FILENAME | SND_NODEFAULT | SND_LOOP | SND_ASYNC
if (-not [MoodflowPlayback]::PlaySound($env:MF_CAPTURE_TEST_WAV,[IntPtr]::Zero,0x2000b)) { throw 'Windows rejected playback on the default endpoint' }
[Console]::WriteLine('PLAYING')
try { [Console]::ReadLine() | Out-Null } finally { [MoodflowPlayback]::PlaySound($null,[IntPtr]::Zero,0) | Out-Null }
`

export async function verifyCaptureAudio({ capture, native, target, testDir, passed }) {
  // Decoding the exported audio checks the actual tone, not just an MP4 metadata field.
  await execFileAsync('ffmpeg', ['-version'], { windowsHide: true, timeout: 10000 })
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
    const { stdout: pcm } = await execFileAsync('ffmpeg', [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-i', file,
      '-map', '0:a:0', '-ac', '1', '-ar', `${sourceRate}`, '-f', 's16le', 'pipe:1',
    ], { encoding: 'buffer', windowsHide: true, timeout: 15000, maxBuffer: 2 * 1024 * 1024 })
    const samples = pcm.length / 2
    assert(samples >= sourceRate * 2.2 && samples < sourceRate * 4, 'Decoded audio duration differs from the recording')
    const segment = sourceRate / 4
    const omega = 2 * Math.PI * frequency / sourceRate
    for (const seconds of [0.5, 1.25, 2]) {
      const start = seconds * sourceRate
      let real = 0
      let imag = 0
      let energy = 0
      for (let index = 0; index < segment; index++) {
        const sample = pcm.readInt16LE(2 * (start + index)) / 32768
        real += sample * Math.cos(omega * index)
        imag += sample * Math.sin(omega * index)
        energy += sample * sample
      }
      const rms = Math.sqrt(energy / segment)
      const coherence = 2 * (real * real + imag * imag) / (energy * segment)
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
