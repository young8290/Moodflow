// Real packaged commands across two independent Hub data roots, using synthetic data.
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { nativeRequests } from './ci-hub-extended.mjs'
import { withWebDav } from './ci-webdav-fixture.mjs'

const title = 'Synthetic recovery note'
const original = 'Synthetic starting text for both replicas.'
const publishedEdit = 'Synthetic edit uploaded by the first replica.'
const offlineEdit = 'Synthetic offline edit from the second replica.'
const password = 'Synthetic entry password for recovery 93!'
const backupRecovery = 'Synthetic-only vault backup recovery 43517!'
const syncConsent = { consent: true, confirm: true, recovery: 'Synthetic-only sync recovery 44586!' }

export async function verifyDataRecovery({ fixture, stage, evaluate, passed, wait }) {
  assert(path.isAbsolute(fixture))
  const backup = path.join(fixture, 'exported.mfvbackup')
  const destination = path.join(fixture, 'shared-sync')
  const objects = path.join(destination, 'MoodflowSync-v1', 'objects')
  const profile = { target: { kind: 'folder', path: destination }, encrypted: true }
  const idFile = path.join(fixture, 'document-id')
  const native = nativeRequests(evaluate)

  // The core publishes its real tools policy after the WebView can render.
  await wait(
    `window.__TAURI_INTERNALS__.invoke('sync_request',{method:'status',payload:'{}'}).then(()=>true,()=>false)`,
    'Packaged core did not authorize native tools after startup',
    40000,
  )

  async function call(tool, method, payload) {
    const result = await native(`${tool}_request`, method, payload)
    assert(result.ok, `${tool}.${method} returned ${result.code}`)
    return result.value
  }
  async function rejected(tool, method, payload, code) {
    const result = await native(`${tool}_request`, method, payload)
    assert(!result.ok && result.code === code, `${tool}.${method}: expected ${code}, got ${result.code ?? 'success'}`)
  }
  const library = (method, payload) => call('library', method, payload)
  const vault = (method, payload) => call('vault', method, payload)
  const sync = (method, payload) => call('sync', method, payload)
  const run = async (options = {}) => (await sync('run', { ...syncConsent, ...options })).report

  if (stage === 'c-webdav') {
    await withWebDav(fixture, async ({ url, username, password: serverPassword, files, policy }) => {
      const davProfile = { target: { kind: 'webdav', url, username }, encrypted: true }
      const insecure = { ...davProfile, target: { ...davProfile.target, url: url.replace('https:', 'http:') } }
      await rejected('sync', 'save', { profile: insecure, revision: null }, 'sync.https')
      await sync('save', { profile: davProfile, revision: null })
      await rejected('sync', 'initialize', { ...syncConsent, password: 'incorrect fixture login' }, 'sync.network')
      assert.equal(files.size, 0)
      const login = { password: serverPassword }
      await sync('initialize', { ...syncConsent, ...login })
      const document = await library('new', { kind: 'note', title: 'Synthetic WebDAV note' })
      document.body = original
      const saved = await library('save', { document, expectedRevision: null })
      assert.equal((await run(login)).uploaded, 1)
      assert.equal((await run(login)).uploaded, 0)
      const manifest = files.get('index.mfsync')
      assert(manifest)
      assert(![...files.values()].some((bytes) => bytes.includes(Buffer.from(original))))
      await passed('webdav-trusted-https-authentication-and-encrypted-upload')

      const args = { ...syncConsent, ...login }
      policy.weakManifestTag = true
      await rejected('sync', 'run', args, 'sync.etag_required')
      policy.weakManifestTag = false
      document.body = publishedEdit
      await library('save', { document, expectedRevision: saved.revision })
      policy.rejectReplacement = true
      await rejected('sync', 'run', args, 'sync.conflict')
      assert.equal(policy.staleWrites, 1)
      assert(files.get('index.mfsync').equals(manifest), 'Rejected write replaced the remote manifest')
      assert.equal((await library('get', { id: saved.metadata.id })).body, publishedEdit)
      policy.rejectReplacement = false
      assert.equal((await run(login)).uploaded, 1)
      assert(!files.get('index.mfsync').equals(manifest), 'Retry did not update the manifest')
      assert.equal((await run(login)).uploaded, 0)
      await passed('webdav-rejects-weak-etag-and-preserves-edit-on-stale-write')
    })
    return
  }

  if (stage === 'a-export') {
    assert.equal((await vault('status')).exists, false)
    await vault('create', { master: 'Synthetic-only first vault master 7514!' })
    const draft = await vault('new')
    const entry = { ...draft.entry, title: 'Synthetic credential for recovery', password }
    const saved = await vault('save', { entry, revision: draft.revision })
    assert.equal((await vault('export_backup', { path: backup, recovery: backupRecovery, revision: saved.revision })).count, 1)
    assert(!(await readFile(backup)).includes(Buffer.from(password)), 'Password was present in the backup bytes')
    await vault('lock')
    await passed('vault-export-before-profile-switch')

    await mkdir(destination)
    await sync('save', { profile, revision: null })
    await sync('initialize', syncConsent)
    assert((await sync('backup_import', { path: backup, backup_recovery: backupRecovery, confirm: true })).imported)
    const document = await library('new', { kind: 'note', title })
    document.body = original
    const note = await library('save', { document, expectedRevision: null })
    await writeFile(idFile, note.metadata.id)
    assert.equal((await run()).uploaded, 1, 'The default run must upload the note and exclude the staged vault backup')
    const files = await readdir(objects)
    assert.equal(files.length, 1)
    assert(!(await readFile(path.join(objects, files[0]))).includes(Buffer.from(original)))
    await writeFile(path.join(fixture, 'initial-object-name'), files[0])
    assert.equal((await run({ include_vault: true })).uploaded, 1)
    await passed('sync-default-omits-staged-vault-backup-explicit-run-publishes-it')
    return
  }

  const id = await readFile(idFile, 'utf8')
  const get = () => library('get', { id })
  async function edit(body) {
    const document = await get()
    document.body = body
    await library('save', { document, expectedRevision: document.revision })
  }

  switch (stage) {
    case 'b-restore': {
      assert.equal((await vault('status')).exists, false)
      assert.equal((await sync('status')).profile, null)
      await sync('save', { profile, revision: null })
      const unavailable = path.join(fixture, 'pending-download.mfsync')
      const objectName = await readFile(path.join(fixture, 'initial-object-name'), 'utf8')
      assert.match(objectName, /^[a-f0-9]{64}\.mfsync$/)
      const object = path.join(objects, objectName)
      await rename(object, unavailable)
      try {
        const deferred = await run()
        assert(deferred.deferred > 0 && deferred.downloaded === 0 && deferred.deleted === 0)
        await rejected('library', 'get', { id }, 'library.operation')
      } finally {
        await rename(unavailable, object)
      }
      assert.equal((await run()).downloaded, 1)
      assert.equal((await get()).body, original)
      await passed('sync-unavailable-object-is-deferred-then-downloads-without-deletion')
      assert.equal((await sync('backup_list')).items.length, 0)
      assert.equal((await run({ include_vault: true })).downloaded, 1)
      const copies = (await sync('backup_list')).items
      assert.equal(copies.length, 1)
      const downloaded = path.join(fixture, 'downloaded.mfvbackup')
      await sync('backup_export', { name: copies[0].name, revision: copies[0].revision, path: downloaded })
      assert((await readFile(downloaded)).equals(await readFile(backup)), 'Synced backup differs from the original')
      assert.equal((await vault('status')).exists, false, 'Sync must not create the local vault')
      await passed('sync-default-defers-remote-vault-backup-and-explicit-run-downloads-it')

      const transfer = { path: downloaded, recovery: backupRecovery }
      await rejected('vault', 'preview_restore', { ...transfer, recovery: 'Synthetic-only incorrect recovery 9954!' }, 'vault.recovery_failed')
      const preview = await vault('preview_restore', transfer)
      assert.equal(preview.count, 1)
      const master = 'Synthetic-only new vault master 1156!'
      await rejected('vault', 'restore', { ...transfer, master, fingerprint: 'stale' }, 'vault.conflict')
      assert.equal((await vault('status')).exists, false)
      const restore = { ...transfer, master, fingerprint: preview.fingerprint }
      assert.equal((await vault('restore', restore)).count, 1)
      const [source, target] = await Promise.all(['a', 'b'].map(async (name) => {
        const bytes = await readFile(path.join(fixture, `profile-${name}`, 'vault', 'vault.mfv'), 'utf8')
        return JSON.parse(bytes)
      }))
      assert(source.id && target.id && source.id !== target.id, 'Recovery did not create a new vault identity')
      await rejected('vault', 'restore', restore, 'vault.conflict')
      await vault('lock')
      assert.equal((await vault('status')).unlocked, false)
      await vault('unlock', { master })
      const list = await vault('list')
      assert.equal(list.items.length, 1)
      const revealed = await vault('reveal', { id: list.items[0].id, field: 'password', revision: list.revision })
      assert(revealed.value === password, 'Restored synthetic password did not match')
      await vault('lock')
      await passed('vault-recovery-rejects-wrong-phrase-stale-preview-and-existing-target')
      await passed('vault-restores-to-new-profile-and-unlocks-with-new-master')
      await edit(offlineEdit)
      break
    }
    case 'a-upload': {
      assert.equal((await get()).body, original)
      await edit(publishedEdit)
      assert.equal((await run()).uploaded, 1)
      await passed('sync-first-replica-publishes-independently-edited-note')
      break
    }
    case 'b-conflict': {
      assert.equal((await get()).body, offlineEdit)
      const report = await run()
      assert.equal(report.conflicts, 1)
      assert.equal((await get()).body, publishedEdit)
      const { items } = await sync('conflicts')
      assert.equal(items.length, 1)
      const { name } = items[0]
      const conflict = await sync('conflict', { name })
      assert.equal(conflict.document.body, offlineEdit)
      const next = await run()
      assert.equal(next.conflicts + next.uploaded + next.downloaded + next.deleted, 0)
      await rejected('sync', 'restore_conflict', { name, revision: conflict.revision, confirm: false }, 'sync.conflict')
      const copy = await sync('restore_conflict', { name, revision: conflict.revision, confirm: true })
      assert.notEqual(copy.restored_id, id)
      assert.equal((await library('get', { id: copy.restored_id })).body, offlineEdit)
      await writeFile(path.join(fixture, 'restored-id'), copy.restored_id)
      await passed('sync-offline-conflict-preserves-both-edits-and-restores-a-separate-copy')
      break
    }
    case 'a-delete': {
      const document = await get()
      assert((await library('delete', { id, revision: document.revision })).deleted)
      assert.equal((await run()).deleted, 1)
      await passed('sync-explicit-local-delete-publishes-tombstone')
      break
    }
    case 'b-deleted': {
      assert.equal((await get()).body, publishedEdit)
      assert.equal((await run()).deleted, 1)
      await rejected('library', 'get', { id }, 'library.operation')
      const next = await run()
      assert.equal(next.conflicts + next.uploaded + next.downloaded + next.deleted, 0)
      const restored = await readFile(path.join(fixture, 'restored-id'), 'utf8')
      assert.equal((await library('get', { id: restored })).body, offlineEdit)
      await passed('sync-remote-delete-persists-with-independent-conflict-copy-intact')
      break
    }
    default:
      assert.fail(`Unknown data recovery stage: ${stage}`)
  }
}
