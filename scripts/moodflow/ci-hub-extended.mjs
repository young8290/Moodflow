// Test real production IPC through the packaged dashboard and synthetic files.
// Do not send real model requests, touch existing user data, or seed credentials.
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export async function verifyExtendedTools({ fixture, evaluate, page, passed, click, wait, command }) {
  assert(path.isAbsolute(fixture))
  const testDir = path.join(fixture, 'extended')
  await mkdir(testDir)
  async function native(command, method, payload = {}) {
    return evaluate(`(async()=>{try { const bytes=await window.__TAURI_INTERNALS__.invoke(${JSON.stringify(command)}, ${JSON.stringify({method,payload:JSON.stringify(payload)})}); return {ok:true,value:JSON.parse(bytes)} } catch(error){return {ok:false,code:error?.code??error?.message_key??String(error)}}})()`)
  }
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

  await page(7, '.library')
  const id = randomUUID()
  const input = path.join(testDir, 'import.md')
  const output = path.join(testDir, 'export.md')
  await writeFile(input, `---\ncapsule: note\nversion: 1\nid: ${id}\ntitle: Extended synthetic import\nupdated_at: "2026-01-01T00:00:00Z"\ntags: [ci]\ncustom_fixture: {retain: true}\n---\n\nSynthetic import body.`)
  const preview = await library('import', {path:input})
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
      if(output.includes('PS ') && output.includes('> '))break
      await new Promise(resolve=>setTimeout(resolve,150))
    }
    assert(output.includes('PS '),'PowerShell prompt did not appear')
    await wait(`document.querySelector('.terminal .xterm-rows')?.textContent.includes('PS ')`, 'PowerShell prompt did not render in terminal emulator')
    await evaluate(`document.querySelector('.terminal .xterm-helper-textarea').focus()`)
    const text = "Write-Output ('Moodflow' + 'ExtendedConPTY' + '123')"
    for (const char of text) {
      await command('Input.dispatchKeyEvent',{type:'char',text:char})
    }
    await new Promise(resolve=>setTimeout(resolve,500))
    await command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13})
    await command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13})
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
    await page(7,'.library')
    await page(12,'.workspace')
    assert((await workspace('terminal_read',{id:session.id,after})).running)
  } finally { await workspace('terminal_end',{id:session.id}) }
  assert.equal((await native('workspace_request','terminal_read',{id:session.id,after:0})).ok,false)
  await passed('workspace-real-conpty-navigate-and-end')

  await page(9,'.vault')
  const master='Synthetic CI master passphrase 47!'
  const recovery='Synthetic backup recovery phrase 1234567890'
  await vault('unlock',{master})
  const listed=await vault('list')
  assert(listed.items.some(item=>item.title==='CI synthetic credential'))
  const backup=path.join(testDir,'vault.mfvbackup')
  const backupResult=await vault('export_backup',{revision:listed.revision,path:backup,recovery})
  assert.equal(backupResult.count,1)
  const bytes=await readFile(backup)
  assert(bytes.length>100)
  assert(!bytes.includes(Buffer.from('Synthetic entry password 42!')))
  assert(!bytes.includes(Buffer.from('CI synthetic credential')))
  await vault('lock')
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
}
