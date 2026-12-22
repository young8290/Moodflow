// Test real production IPC through the packaged dashboard and synthetic files.
// Do not send real model requests, touch existing user data, or seed credentials.
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { qrRows, verifyCaptureMedia } from './ci-hub-capture-media.mjs'
import { verifyCaptureScroll } from './ci-hub-capture-scroll.mjs'
import { verifyCaptureMonitor } from './ci-hub-capture-monitor.mjs'
import { verifyCaptureAudio, verifyNoAudioDevice } from './ci-hub-capture-audio.mjs'
import { verifyToolHotkeys } from './ci-hub-tool-hotkeys.mjs'
import { verifyClipboard } from './ci-hub-clipboard.mjs'

const execFileAsync = promisify(execFile)

export function nativeRequests(evaluate) {
  return async (command, method, payload = {}) => {
    return evaluate(`(async()=>{try { const bytes=await window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify({method,payload:JSON.stringify(payload)})}); return {ok:true,value:JSON.parse(bytes)} } catch(error){return {ok:false,code:error?.code??error?.message_key??String(error)}}})()`)
  }
}

export async function verifyExtendedTools({ fixture, evaluate, page, passed, click, input, wait, command, withWebview }) {
  assert(path.isAbsolute(fixture))
  const testDir = path.join(fixture, 'extended')
  await mkdir(testDir)
  const native = nativeRequests(evaluate)
  async function call(command, method, payload) {
    const result = await native(command, method, payload)
    assert(result.ok, `${command}.${method} failed: ${result.code}`)
    return result.value
  }
  const library = (method, payload) => call('library_request', method, payload)
  const citation = (method, payload) => call('citation_request', method, payload)
  const workspace = (method, payload) => call('workspace_request', method, payload)
  const vault = (method, payload) => call('vault_request', method, payload)
  const sync = (method, payload) => call('sync_request', method, payload)

  if (process.env.MF_ACCEPTANCE_HOTKEYS === '1') {
    await verifyToolHotkeys({ evaluate, page, passed, wait, withWebview })
  }

  if (process.env.MF_ACCEPTANCE_CLIPBOARD === '1') {
    await verifyClipboard({ call, evaluate, page, passed, click, input, wait })
  }

  if (process.env.MF_ACCEPTANCE_INPUT_TOOLS === '1') {
    const ime = (method,payload) => call('ime_tools',method,payload)
    const chord = await ime('chord.get')
    const text=JSON.stringify({...JSON.parse(chord.text),name:'Moodflow synthetic chord'})
    const chordPath=path.join(testDir,'synthetic-chord.json')
    assert((await ime('chord.exportFile',{path:chordPath,text})).exported)
    assert.equal((await ime('chord.readFile',{path:chordPath})).text,text)
    const save={text,revision:chord.revision,activeRevision:chord.activeRevision,apply:true}
    const saved=await ime('chord.save',save)
    assert(saved.enabled)
    assert.equal(JSON.parse(saved.text).name,'Moodflow synthetic chord')
    assert.equal((await native('ime_tools','chord.save',save)).ok,false)
    assert.equal((await ime('chord.get')).activeRevision,saved.activeRevision)
    await passed('input-chord-file-roundtrip-apply-and-revision')

    const scheme='mf_ci_fixture'
    const source=path.join(testDir,'rime-source')
    const archive=path.join(testDir,'rime.zip')
    await mkdir(source)
    await writeFile(path.join(source,`${scheme}.schema.yaml`),`schema:\n  schema_id: ${scheme}\n  name: Synthetic table\nengine:\n  translators: [table_translator]\ntranslator:\n  dictionary: ${scheme}\n`)
    const dict=path.join(source,`${scheme}.dict.yaml`)
    const header=`---\nname: ${scheme}\nversion: "1"\n...\n`
    await writeFile(dict,`${header}测试\tcesh\t100\n`)
    const quote=value=>`'${value.replaceAll("'","''")}'`
    async function zip() {
      const script=`$ErrorActionPreference='Stop'; Compress-Archive -Path ${quote(path.join(source,'*'))} -DestinationPath ${quote(archive)} -Force`
      await execFileAsync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:10000,maxBuffer:4096})
    }
    await zip()
    const preview=await ime('scheme.rimePreview',{path:archive})
    assert.equal(preview.schemes.length,1)
    const ids=preview.schemes.map(item=>item.id)
    await writeFile(dict,`${header}测试\tcesh\t101\n`)
    await zip()
    const stale=await native('ime_tools','scheme.rimeImport',{path:archive,sha256:preview.sha256,ids})
    assert.equal(stale.ok,false,'Changed Rime source was accepted without a fresh preview')
    const current=await ime('scheme.rimePreview',{path:archive})
    assert.notEqual(current.sha256,preview.sha256)
    const imported=await ime('scheme.rimeImport',{path:archive,sha256:current.sha256,ids})
    assert.equal(imported.results.length,1)
    assert.equal(imported.results[0].id,ids[0])
    assert(imported.results[0].result && !imported.results[0].error,'Confirmed synthetic scheme was not imported')
    await passed('input-rime-preview-rejects-changed-source-and-imports')
  }

  if (process.env.MF_ACCEPTANCE_CAPTURE === '1') {
    await page(11,'.capture')
    const capture = (method,payload) => call('capture_request',method,payload)
    const title=`Moodflow capture fixture ${randomUUID()}`
    const media = process.env.MF_ACCEPTANCE_CAPTURE_MEDIA === '1'
    const qrDrawing = media ? `
$bitmap=[Drawing.Bitmap]::new(164,164)
$graphics=[Drawing.Graphics]::FromImage($bitmap)
$graphics.Clear([Drawing.Color]::White)
$rows='${qrRows.join(' ')}'.Split(' ')
for ($y=0; $y -lt $rows.Count; $y++) {
    for ($x=0; $x -lt $rows[$y].Length; $x++) {
        if ($rows[$y][$x] -eq '1') { $graphics.FillRectangle([Drawing.Brushes]::Black,($x+4)*5,($y+4)*5,5,5) }
    }
}
$graphics.Dispose()
$qr=[Windows.Forms.PictureBox]::new()
$qr.SetBounds(238,174,164,164)
$qr.Image=$bitmap
$form.Controls.Add($qr)
$qr.BringToFront()
$label.Dock=[Windows.Forms.DockStyle]::None
$label.SetBounds(0,46,640,110)
` : ''
    const script=`$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form=[Windows.Forms.Form]::new()
$form.Text='${title}'
$form.ClientSize=[Drawing.Size]::new(640,${media ? 350 : 240})
$form.ShowInTaskbar=$true
$form.TopMost=$true
$form.Add_Shown({ [Console]::WriteLine("READY " + $form.Handle.ToInt64()) })
$label=[Windows.Forms.Label]::new()
$label.Font=[Drawing.Font]::new('Segoe UI',36,[Drawing.FontStyle]::Bold)
$label.Text='MOODFLOW 12345'
$label.TextAlign=[Drawing.ContentAlignment]::MiddleCenter
$label.Dock=[Windows.Forms.DockStyle]::Fill
$form.BackColor=[Drawing.Color]::White
$form.Controls.Add($label)
${qrDrawing}
$swatch=[Windows.Forms.Panel]::new()
$swatch.SetBounds(12,12,25,25)
$form.Controls.Add($swatch)
$swatch.BringToFront()
$ticks=[Windows.Forms.Timer]::new()
$ticks.Interval=100
$ticks.Add_Tick({if($swatch.BackColor -eq [Drawing.Color]::Navy){$swatch.BackColor=[Drawing.Color]::Maroon}else{$swatch.BackColor=[Drawing.Color]::Navy}})
$ticks.Start()
$form.ShowDialog() | Out-Null
`
    const encoded=Buffer.from(script,'utf16le').toString('base64')
    const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-STA','-EncodedCommand',encoded],{windowsHide:false,stdio:['ignore','pipe','pipe']})
    const closed=new Promise(resolve=>child.once('close',resolve))
    child.on('error',()=>{})
    let diagnostics=''
    child.stderr.on('data',data=>{ diagnostics=(diagnostics+data.toString()).slice(-500) })
    let ready=''
    child.stdout.on('data',data=>{ ready=(ready+data.toString()).slice(-100) })
    try {
      const status=await capture('status')
      assert(status.supported && status.helper)
      const deadline=Date.now()+25000
      while (!/READY \d+/.test(ready) && Date.now()<deadline) {
        assert.equal(child.exitCode,null,`Synthetic capture process exited: ${diagnostics}`)
        await new Promise(resolve=>setTimeout(resolve,200))
      }
      const hwnd=Number(/READY (\d+)/.exec(ready)?.[1])
      assert(Number.isSafeInteger(hwnd) && hwnd>0,`Synthetic capture window did not open: ${diagnostics}`)
      const {ocr_available:ocrAvailable}=await capture('targets')
      const target={kind:'window',hwnd,pid:child.pid}
      const request={operation:'screenshot',target}
      const result=await native('capture_request','start',{request})
      if (!result.ok) {
        // Separate a worker/OS failure from a failure in the Hub supervision path.
        const executable=path.join(fixture,'bin','moodflow-capture.exe')
        const probe=spawn(executable,[],{windowsHide:true,stdio:['pipe','pipe','ignore']})
        const completion=new Promise((resolve,reject)=>{
          probe.once('error',reject)
          probe.once('close',resolve)
        })
        let output=''
        probe.stdout.on('data',data=>{ output=(output+data.toString()).slice(-1000) })
        probe.stdin.on('error',()=>{})
        probe.stdin.write(JSON.stringify({...request,output:path.join(testDir,'native-probe.png')})+'\n')
        const timer=setTimeout(()=>probe.kill(),12000)
        try { await completion } finally { clearTimeout(timer); probe.stdin.destroy() }
        const diagnostic=JSON.parse(output)
        assert.fail(`Hub screenshot returned ${result.code}; packaged worker returned ${diagnostic.ok?'success':diagnostic.error}`)
      }
      const {asset}=result.value
      assert.equal(asset.extension,'png')
      const screenshot=path.join(testDir,'synthetic.png')
      assert((await capture('export',{id:asset.id,path:screenshot})).exported)
      const png=await readFile(screenshot)
      assert.equal(createHash('sha256').update(png).digest('hex'),asset.sha256)
      assert.equal(png.readUInt32BE(16),asset.width)
      assert.equal(png.readUInt32BE(20),asset.height)
      assert(ocrAvailable,'Windows OCR language is missing on the isolated runner')
      const recognized=await capture('ocr',{id:asset.id})
      assert(/MOODFLOW\s*12345/i.test(recognized.text),'Native OCR did not recognize the synthetic text')
      await passed('capture-packaged-window-screenshot-export-and-ocr')
      if (media) {
        await verifyCaptureMedia({ capture, native, target, testDir, evaluate, passed, click, wait, command, asset })
      }
      if (process.env.MF_ACCEPTANCE_CAPTURE_SCROLL === '1') {
        await verifyCaptureScroll({ capture, native, target, testDir, evaluate, passed, wait, fixture })
      }
      if (process.env.MF_ACCEPTANCE_CAPTURE_AUDIO === '1') {
        await verifyCaptureAudio({ capture, native, target, testDir, evaluate, passed })
      }
      if (process.env.MF_ACCEPTANCE_CAPTURE_NO_AUDIO_DEVICE === '1') {
        await verifyNoAudioDevice({ capture, native, target, fixture, passed })
      }
      if (process.env.MF_ACCEPTANCE_CAPTURE_MONITOR === '1') {
        await verifyCaptureMonitor({ capture, native, testDir, evaluate, passed })
      }
    } finally {
      child.kill()
      await closed
      await capture('release')
    }
  }

  await page(7, '.library')
  const id = randomUUID()
  const markdown = path.join(testDir, 'import.md')
  const output = path.join(testDir, 'export.md')
  await writeFile(markdown, `---\ncapsule: note\nversion: 1\nid: ${id}\ntitle: Extended synthetic import\nupdated_at: "2026-01-01T00:00:00Z"\ntags: [ci]\ncustom_fixture: {retain: true}\n---\n\nSynthetic import body.`)
  const preview = await library('import', {path:markdown})
  assert.equal(preview.revision, '')
  assert.deepEqual(preview.metadata.custom_fixture, {retain:true})
  const saved = await library('save', {document:preview,expectedRevision:null})
  await library('export', {id,path:output})
  const roundtrip = await library('import', {path:output})
  assert.deepEqual(roundtrip.metadata.custom_fixture, {retain:true})
  assert.equal(roundtrip.body, preview.body)
  const edit = structuredClone(saved)
  edit.body = 'Synthetic edited document.'
  await library('save', {document:edit,expectedRevision:saved.revision})
  assert.equal((await native('library_request','save',{document:saved,expectedRevision:saved.revision})).ok,false)
  assert.equal((await library('get',{id})).body,edit.body)
  await passed('library-markdown-roundtrip-and-conflict')

  const reference = {kind:'book',title:'Synthetic bibliography specimen',authors:'Doe, Jane',year:'2025',publisher:'Fixture Press'}
  const formatted = await citation('format',{reference,style:'gbt-compatible'})
  assert.deepEqual(formatted.missing,[])
  assert(formatted.text.includes(reference.title))
  const bibliography = path.join(testDir,'bibliography.bib')
  await citation('export',{reference,format:'bibtex',path:bibliography})
  const imported = await citation('import',{path:bibliography})
  assert.equal(imported.references.length,1)
  assert.equal(imported.references[0].title,reference.title)
  await passed('citation-offline-bibtex-roundtrip')

  await page(9,'.vault')
  const master='Synthetic CI master passphrase 47!'
  const recovery='Synthetic backup recovery phrase 1234567890'
  // Unlock through the page so its initial status poll and its list agree.
  await input('.vault form.unlock > label:first-of-type input', master)
  await click('.vault form.unlock button.primary')
  await wait(`document.querySelector('.vault .toolbar')`, 'Backup fixture vault did not unlock')
  const listed=await vault('list')
  assert(listed.items.some(item=>item.title==='CI synthetic credential'))
  const backup=path.join(testDir,'vault.mfvbackup')
  const backupResult=await vault('export_backup',{revision:listed.revision,path:backup,recovery})
  assert.equal(backupResult.count,1)
  const bytes=await readFile(backup)
  assert(bytes.length>100)
  assert(!bytes.includes(Buffer.from('Synthetic entry password 42!')))
  assert(!bytes.includes(Buffer.from('CI synthetic credential')))
  await click('.vault header button')
  await wait(`document.querySelector('.vault form.unlock')`, 'Backup fixture vault did not lock')
  assert.equal((await native('vault_request','list',{})).ok,false)
  await passed('vault-encrypted-backup-and-native-lock')

  await page(13,'.sync-page')
  const shared=path.join(testDir,'sync-destination')
  await mkdir(shared)
  const syncProfile={target:{kind:'folder',path:shared},encrypted:true}
  await sync('save',{profile:syncProfile,revision:null})
  const consent={consent:true,confirm:true,recovery:'Synthetic sync recovery phrase 1234567890',include_vault:false}
  await sync('initialize',consent)
  assert.equal((await native('sync_request','run',{...consent,consent:false})).ok,false)
  const uploaded=await sync('run',consent)
  assert(uploaded.report.uploaded>=2,'Expected both local notes to upload')
  const store=path.join(shared,'MoodflowSync-v1')
  const index=await readFile(path.join(store,'index.mfsync'))
  assert(!index.includes(Buffer.from('Extended synthetic import')))
  const objects=await readdir(path.join(store,'objects'))
  assert(objects.length>=2)
  for(const name of objects){
    const data=await readFile(path.join(store,'objects',name))
    assert(!data.includes(Buffer.from(edit.body)))
    assert(!data.includes(Buffer.from('Synthetic entry password 42!')))
  }
  const next=await sync('run',consent)
  assert.equal(next.report.uploaded,0)
  assert.equal(next.report.downloaded,0)
  await passed('sync-real-encrypted-folder-and-idempotent-run')

  await page(12, '.workspace')
  const session = (await workspace('create',{kind:'terminal',title:'Synthetic terminal'})).session
  await click('.workspace [role=tab]:nth-child(3)')
  await wait(`Array.from(document.querySelectorAll('.workspace aside button')).some(e=>e.textContent.includes('Synthetic terminal'))`, 'Terminal session did not appear')
  await evaluate(`Array.from(document.querySelectorAll('.workspace aside button')).find(e=>e.textContent.includes('Synthetic terminal')).click()`)
  await wait(`document.querySelector('.terminal .xterm-helper-textarea')`, 'Terminal emulator did not mount')
  await workspace('terminal_start',{id:session.id,directory:testDir,cols:80,rows:24})
  try {
    // The command itself does not contain the contiguous proof text; only its output does.
    let after=0, output=''
    const promptDeadline=Date.now()+15000
    while (Date.now()<promptDeadline) {
      const poll=await workspace('terminal_read',{id:session.id,after})
      after=poll.after
      assert(poll.running,'Terminal exited during startup')
      output += Buffer.from(poll.data,'base64').toString('utf8')
      if(output.includes('PS ') && output.includes('>'))break
      await new Promise(resolve=>setTimeout(resolve,150))
    }
    assert(output.includes('PS '),'PowerShell prompt did not appear')
    await wait(`document.querySelector('.terminal .xterm-rows')?.textContent.includes('PS ')`, 'PowerShell prompt did not render in terminal emulator')
    const text = "'Moodflow'+'ExtendedConPTY123'"
    await workspace('terminal_input',{id:session.id,data:Buffer.from(text).toString('base64')})
    await new Promise(resolve=>setTimeout(resolve,500))
    await workspace('terminal_input',{id:session.id,data:Buffer.from('\r').toString('base64')})
    const deadline=Date.now()+25000
    while (Date.now()<deadline) {
      const poll=await workspace('terminal_read',{id:session.id,after})
      after=poll.after
      assert(poll.running,'Terminal exited before explicit end')
      output += Buffer.from(poll.data,'base64').toString('utf8')
      if(output.includes('MoodflowExtendedConPTY123'))break
      await new Promise(resolve=>setTimeout(resolve,150))
    }
    assert(output.includes('MoodflowExtendedConPTY123'),`Terminal command output missing: ${JSON.stringify(output.slice(-600))}`)
    await wait(`document.querySelector('.terminal .xterm-rows')?.textContent.includes('MoodflowExtendedConPTY123')`, 'Native PowerShell output did not render')
    await page(7,'.library')
    await page(12,'.workspace')
    assert((await workspace('terminal_read',{id:session.id,after})).running)
  } finally { await workspace('terminal_end',{id:session.id}) }
  assert.equal((await native('workspace_request','terminal_read',{id:session.id,after:0})).ok,false)
  await passed('workspace-real-conpty-navigate-and-end')

  if (process.env.MF_ACCEPTANCE_MCP === '1') {
    const inbox = (await workspace('create',{kind:'inbox',title:'Synthetic MCP inbox'})).session
    const gateway = await workspace('gateway_start',{port:0})
    try {
      const url = new URL('/mcp',gateway.address)
      assert.equal(url.protocol,'http:')
      assert.equal(url.hostname,'127.0.0.1')
      assert(Number(url.port)>1023)
      const bufferBefore = await call('ime_tools','buffer.read')
      await workspace('gateway_token')
      // The ephemeral credential stays in memory on the isolated runner.
      const {stdout} = await execFileAsync('powershell.exe',['-NoProfile','-NonInteractive','-Command','Get-Clipboard -Raw'],{windowsHide:true,timeout:10000,maxBuffer:1024})
      const token=stdout.trim()
      assert(/^[a-f0-9]{64}$/.test(token),'Native token clipboard did not return a credential')
      let id=0
      function post(method,params={},headers={}) {
        return fetch(url,{method:'POST',headers:{'content-type':'application/json',...headers},
          body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params}),redirect:'error',signal:AbortSignal.timeout(5000)})
      }
      const auth={authorization:`Bearer ${token}`}
      assert.equal((await post('tools/list')).status,401)
      assert.equal((await post('tools/list',{}, {...auth,origin:'http://127.0.0.1'})).status,403)
      async function rpc(method,params) {
        const response=await post(method,params,auth)
        assert.equal(response.status,200,`MCP ${method} returned HTTP ${response.status}`)
        return response.json()
      }
      assert.equal((await rpc('initialize',{protocolVersion:'2025-11-25'})).result.protocolVersion,'2025-11-25')
      assert.deepEqual((await rpc('tools/list')).result.tools.map(tool=>tool.name),[
        'workspace_push','workspace_stream_begin','workspace_stream_chunk','workspace_stream_finish','workspace_stream_cancel',
      ])
      const text='Synthetic local MCP message.'
      const messageId=randomUUID()
      const pushed=await rpc('tools/call',{name:'workspace_push',arguments:{session_id:inbox.id,message_id:messageId,text}})
      assert.equal(pushed.result.isError,false)
      assert.deepEqual(pushed.result.structuredContent,{accepted:true,message_id:messageId})
      assert(!JSON.stringify(pushed).includes(text),'MCP response exposed message body')
      assert.equal((await rpc('resources/read',{uri:'workspace://inbox'})).error.code,-32601)
      const stored=(await workspace('get',{id:inbox.id})).session
      assert.equal(stored.messages.length,1)
      assert.equal(stored.messages[0].role,'external')
      assert.equal(stored.messages[0].body,text)
      assert.deepEqual(await call('ime_tools','buffer.read'),bufferBefore,'External push changed the input Buffer')
    } finally { await workspace('gateway_stop') }
    assert.equal((await workspace('gateway_status')).enabled,false)
    await passed('workspace-real-mcp-inbox-with-explicit-local-review')
  }
}
