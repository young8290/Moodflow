# Publish a verified public beta built by Moodflow Package on main.
# This script runs after all system-acceptance jobs succeed. It creates a draft,
# verifies uploaded asset digests against local bytes, then publishes it.
param([Parameter(Mandatory)][long]$RunId,[Parameter(Mandatory)][long]$PortableRunId,[Parameter(Mandatory)][string]$Version,[long]$UpgradeRunId,[long]$RecoveryRunId,[long]$HubRunId)
$ErrorActionPreference = 'Stop'
$repo = 'young8290/Moodflow'
if ($Version -notmatch '^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)-beta\.[1-9][0-9]*$') { throw 'Expected a numbered beta version.' }
$tag = "v$Version"
function Invoke-Gh([string[]]$Arguments) {
    $result = & gh @Arguments
    if ($LASTEXITCODE -ne 0) { throw "GitHub operation failed: $($Arguments[0]) $($Arguments[1])" }
    return $result
}
function Get-Json([string[]]$Arguments) { return (Invoke-Gh $Arguments | Out-String | ConvertFrom-Json) }
$run = Get-Json @('api',"repos/$repo/actions/runs/$RunId")
if ($run.name -cne 'Moodflow Package' -or $run.event -cne 'workflow_dispatch' -or $run.head_branch -cne 'main' -or
    $run.head_repository.full_name -cne $repo -or $run.status -cne 'completed' -or $run.head_sha -notmatch '^[0-9a-f]{40}$') { throw 'Expected a completed main-branch Windows candidate run.' }
$jobs = Get-Json @('api',"repos/$repo/actions/runs/$RunId/jobs?per_page=100")
foreach ($name in @('Windows 安装包','Windows 安装与卸载验收','Windows 真实 TSF 与权限隔离验收')) {
    if (@($jobs.jobs | Where-Object { $_.name -ceq $name -and $_.conclusion -ceq 'success' }).Count -ne 1) { throw "Missing successful acceptance job: $name" }
}
$requireUpgrade = $Version -ne '0.124.1-beta.1'
$remediatedJobs = @()
function Assert-CandidateRecheck([long]$RecheckId) {
    $checked = Get-Json @('api',"repos/$repo/actions/runs/$RecheckId")
    if ($checked.path -cne '.github/workflows/moodflow-windows-dictionary-recovery.yml' -or $checked.event -cne 'workflow_dispatch' -or $checked.head_repository.full_name -cne $repo -or $checked.head_branch -cne 'main' -or $checked.conclusion -cne 'success') { throw 'Expected a successful recheck of the verified package.' }
}
if ($RecoveryRunId) {
    Assert-CandidateRecheck $RecoveryRunId
    $remediatedJobs += 'Windows 用户词库实包恢复验收'
} else {
    if (@($jobs.jobs | Where-Object { $_.name -ceq 'Windows 用户词库实包恢复验收' -and $_.conclusion -ceq 'success' }).Count -ne 1) { throw 'Dictionary recovery acceptance is required.' }
    $RecoveryRunId = $RunId
}
$independentHub = [bool]$HubRunId
if ($independentHub) {
    Assert-CandidateRecheck $HubRunId
    $remediatedJobs += 'Windows 完整包界面与原生调用验收'
} else {
    if (@($jobs.jobs | Where-Object { $_.name -ceq 'Windows 完整包界面与原生调用验收' -and $_.conclusion -ceq 'success' }).Count -ne 1) { throw 'Native Hub acceptance is required.' }
    $HubRunId = $RunId
}
if ($UpgradeRunId) {
    $upgradeRun = Get-Json @('api',"repos/$repo/actions/runs/$UpgradeRunId")
    if (-not $requireUpgrade -or $upgradeRun.name -cne 'Windows Upgrade Acceptance' -or $upgradeRun.head_repository.full_name -cne $repo -or $upgradeRun.head_branch -cne 'main' -or $upgradeRun.conclusion -cne 'success') { throw 'Expected a successful independent cross-version upgrade acceptance.' }
    $remediatedJobs += 'Windows 跨版本升级验收'
} else {
    if ($requireUpgrade -and @($jobs.jobs | Where-Object { $_.name -ceq 'Windows 跨版本升级验收' -and $_.conclusion -ceq 'success' }).Count -ne 1) { throw 'Cross-version upgrade acceptance is required.' }
    $UpgradeRunId = $RunId
}
if ($run.conclusion -notin @('success','failure') -or @($jobs.jobs | Where-Object { $_.conclusion -notin @('success','skipped') -and $_.name -cnotin $remediatedJobs }).Count) { throw 'Unresolved candidate acceptance failure.' }
$portableRun = Get-Json @('api',"repos/$repo/actions/runs/$PortableRunId")
if ($portableRun.name -cne 'Windows Portable Acceptance' -or $portableRun.head_repository.full_name -cne $repo -or $portableRun.head_branch -cne 'main' -or $portableRun.conclusion -cne 'success') { throw 'Successful portable acceptance is required.' }
$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$work = Join-Path $root "dist/public-$Version-$RunId"
if (Test-Path -LiteralPath $work) { throw "Use a fresh candidate output directory; existing evidence is at $work" }
New-Item -ItemType Directory -Path $work | Out-Null
foreach ($artifact in @('Moodflow-Setup','Moodflow-Install-Smoke','Moodflow-TSF-E2E','stage-windows')) {
    Invoke-Gh @('run','download',"$RunId",'-R',$repo,'-n',$artifact,'-D',(Join-Path $work $artifact)) | Out-Host
}
Invoke-Gh @('run','download',"$HubRunId",'-R',$repo,'-n','Moodflow-Hub-UI','-D',(Join-Path $work 'Moodflow-Hub-UI')) | Out-Host
Invoke-Gh @('run','download',"$RecoveryRunId",'-R',$repo,'-n','Moodflow-Dictionary-Recovery','-D',(Join-Path $work 'Moodflow-Dictionary-Recovery')) | Out-Host
if ($requireUpgrade) {
    Invoke-Gh @('run','download',"$UpgradeRunId",'-R',$repo,'-n','Moodflow-Upgrade-Smoke','-D',(Join-Path $work 'Moodflow-Upgrade-Smoke')) | Out-Host
}
Invoke-Gh @('run','download',"$PortableRunId",'-R',$repo,'-n','Moodflow-Portable-Smoke','-D',(Join-Path $work 'Moodflow-Portable-Smoke')) | Out-Host
$dist = Join-Path $work 'Moodflow-Setup'
$distribution = Get-Content -LiteralPath (Join-Path $dist 'distribution.json') -Raw | ConvertFrom-Json
if ($distribution.version -cne $Version -or $distribution.commit -cne $run.head_sha -or -not $distribution.portablePayloadVerified -or $distribution.setupSignature -cne 'NotSigned') { throw 'Candidate distribution identity or signing state does not match.' }
$portableReceipt = Get-Content -LiteralPath (Join-Path $work 'Moodflow-Portable-Smoke/portable-smoke.json') -Raw | ConvertFrom-Json
if ($portableReceipt.failure -or $portableReceipt.version -cne $Version -or $portableReceipt.portableSha256 -cne $distribution.portable.sha256 -or @($portableReceipt.checks).Count -ne 4) { throw 'Portable runtime evidence does not match the candidate.' }
foreach ($asset in @($distribution.setup,$distribution.portable)) {
    $file = Get-Item -LiteralPath (Join-Path $dist $asset.name)
    $sha = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($file.Length -ne $asset.size -or $sha -cne $asset.sha256) { throw "Candidate bytes changed: $($asset.name)" }
    if ([IO.File]::ReadAllText($file.FullName+'.sha256').Trim() -cne "$sha  $($asset.name)") { throw 'Sidecar mismatch.' }
}
$install = Get-Content -LiteralPath (Join-Path $work 'Moodflow-Install-Smoke/install-smoke.json') -Raw | ConvertFrom-Json
$ui = Get-Content -LiteralPath (Join-Path $work 'Moodflow-Hub-UI/hub-ui-smoke.json') -Raw | ConvertFrom-Json
$processes = Get-Content -LiteralPath (Join-Path $work 'Moodflow-Hub-UI/hub-ui-processes.json') -Raw | ConvertFrom-Json
if ($install.failure -or $install.setupSha256 -cne $distribution.setup.sha256 -or @($install.tests).Count -ne 6 -or
    @($install.dllRegistrations).Count -ne 2 -or @($install.dllRegistrations | Where-Object { -not $_.copyMatches -or -not $_.appPackagesReadExecute -or -not $_.restrictedPackagesReadExecute }).Count) { throw 'Installer acceptance evidence is incomplete.' }
$expectedUiChecks = @('library-save','library-reload','offline-dictionary','vault-native-roundtrip','workspace-local-note','offline-latex-and-consent','explicit-buffer-roundtrip','capture-entry','sync-entry','background-wake-keeps-onboarding','capture-packaged-window-screenshot-export-and-ocr','library-markdown-roundtrip-and-conflict','citation-offline-bibtex-roundtrip','vault-encrypted-backup-and-native-lock','sync-real-encrypted-folder-and-idempotent-run','workspace-real-conpty-navigate-and-end','buffer-tools-mfp-opens-packaged-pages')
$expectedUiChecks += @('capture-window-qr-decoded-by-native-helper','capture-abort-leaves-no-published-asset','capture-packaged-mp4-cropped-recording-and-export','capture-packaged-gif-cropped-recording-and-export','capture-editor-pointer-crop-produces-a-new-native-asset','capture-editor-rectangle-mark-is-persisted-in-a-new-png','capture-pinned-window-protects-asset-until-unpinned')
if ($ui.failure -or @($ui.checks).Count -ne $expectedUiChecks.Count -or @($expectedUiChecks | Where-Object { $_ -cnotin $ui.checks }).Count -or $processes.hubExited -or $processes.hubWindowHung -or -not $processes.backgroundWakeExited -or $processes.backgroundWakeExitCode -ne 0) { throw 'Native window acceptance evidence is incomplete.' }
$recoveryPath = Join-Path $work 'Moodflow-Dictionary-Recovery/user-dictionary-recovery.json'
$recovery = Get-Content -LiteralPath $recoveryPath -Raw | ConvertFrom-Json
$expectedRecovery = @('packaged-cli-offline-recovery-and-offline-inspect','packaged-cli-recovery-refuses-to-overwrite-existing-export','packaged-cli-preserves-corrupt-source-and-publishes-no-partial-export','packaged-cli-restores-synthetic-phrase-in-fresh-database-and-restarts')
$zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $dist $distribution.portable.name))
try {
    $binaryHashes = @{}
    foreach ($binary in @('moodflow_core.exe','moodflow_hub.exe')) {
        $stream = $zip.GetEntry("Moodflow-$Version/$binary").Open()
        try { $binaryHashes[$binary] = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)).ToLowerInvariant() } finally { $stream.Dispose() }
    }
} finally { $zip.Dispose() }
if ($independentHub -and ("$($processes.packageRun)" -cne "$RunId" -or $processes.hubSha256 -cne $binaryHashes['moodflow_hub.exe'])) { throw 'Native Hub receipt does not match the candidate.' }
if ($recovery.failure -or "$($recovery.packageRun)" -cne "$RunId" -or $recovery.coreSha256 -cne $binaryHashes['moodflow_core.exe'] -or @($recovery.checks).Count -ne $expectedRecovery.Count -or @($expectedRecovery | Where-Object { $_ -cnotin $recovery.checks }).Count) { throw 'Dictionary recovery receipt does not match the candidate.' }
$tokens = [ordered]@{ordinary='0:0';appcontainer='1:0';lpac='1:1'}
foreach ($kind in $tokens.Keys) {
    $folder = Join-Path $work "Moodflow-TSF-E2E/tsf-e2e-$kind"
    if ([IO.File]::ReadAllText((Join-Path $folder 'token')).Trim() -cne $tokens[$kind]) { throw 'TSF token mismatch.' }
    $privacy = if ($kind -eq 'ordinary') {'owner allowed'} else {'sandbox denied'}
    if ([IO.File]::ReadAllText((Join-Path $folder 'private-rpc')).Trim() -cne $privacy) { throw 'TSF RPC privacy mismatch.' }
    foreach ($marker in @('ready','delivered','switched','finish','passed')) {
        if ([IO.File]::ReadAllText((Join-Path $folder $marker)).Trim() -cne 'ok') { throw "TSF acceptance marker failed: $kind/$marker" }
    }
}
$metadata = Get-Content -LiteralPath (Join-Path $dist 'latest.json') -Raw | ConvertFrom-Json
if ($metadata.version -cne $Version -or $metadata.tag -cne $tag -or $metadata.sha256 -cne $distribution.setup.sha256 -or $metadata.size -ne $distribution.setup.size) { throw 'Published update metadata mismatch.' }
$receipt = [ordered]@{version=$Version;sourceCommit=$run.head_sha;workflowRun=$RunId;portableRun=$PortableRunId;distribution=$distribution;installer=$install.tests;portable=$portableReceipt.checks;nativeUiRun=$HubRunId;nativeUi=$ui.checks;dictionaryRecoveryRun=$RecoveryRunId;dictionaryRecovery=$recovery;tsf=$tokens;signature='NotSigned'}
if ($requireUpgrade) {
    $upgrade = Get-Content -LiteralPath (Join-Path $work 'Moodflow-Upgrade-Smoke/windows-upgrade.json') -Raw | ConvertFrom-Json
    if ($upgrade.failure -or $upgrade.version -cne $Version -or $upgrade.setupSha256 -cne $distribution.setup.sha256 -or @($upgrade.checks).Count -ne 4) { throw 'Cross-version upgrade receipt does not match this candidate.' }
    $receipt.upgrade = $upgrade
    $receipt.upgradeRun = $UpgradeRunId
}
$receipt | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $dist 'acceptance.json') -Encoding utf8
$upgradeNotes = if ($requireUpgrade) { "`n- 已通过从 $($upgrade.previousVersion) 原地升级并保留用户资料的验收。" } else { '' }
$notes = @"
<!-- user-facing:start -->
Moodflow Windows $Version 公开测试版

适用于 Windows 10/11 64 位。包含拼音、五笔、混输、Buffer、并击、剪贴板历史、Rime 导入，以及 Hub 资料库、离线词典、密码库、文献工具、截图录屏、工作区、同步与 AI 工具。

- 安装版：下载安装 Moodflow-Setup-$Version.exe，按向导操作。使用 Win + Space 切换输入法。
- 便携版：解压 Moodflow-Portable-$Version.zip 到独立目录，运行 wind_portable.exe；需具备 WebView2，注册输入法可能请求管理员权限。
- 默认卸载保留用户资料。完整性校验使用同名 .sha256 文件。
- 当前公开测试版尚未配备商业代码签名证书，Windows 可能显示未知发布者。请使用本项目发布页提供的正版文件。
- AI 联网、加密同步需用户自行配置服务。正式市场源、多屏及部分第三方应用仍在进一步验收。请勿将测试版作为重要资料的唯一副本。$upgradeNotes
<!-- user-facing:end -->

自动验证已通过六阶段安装卸载、$($ui.checks.Count) 项打包界面及原生调用、用户词库离线导出和检查、普通/AppContainer/LPAC 三类真实 TSF 宿主、双架构 COM 权限，以及便携启动、停止和重启。捕获检查涵盖单窗口截图、OCR、二维码、录制、裁剪、标注及贴图。

构建来源：https://github.com/$repo/actions/runs/$RunId
对应源码：$($run.head_sha)
验收摘要：acceptance.json
"@
$notesPath = Join-Path $dist "Moodflow-$Version-Release.md"
[IO.File]::WriteAllText($notesPath,$notes,[Text.UTF8Encoding]::new($false))
$installerLicense = 'moodflow-installer-MIT.txt'
Copy-Item -LiteralPath (Join-Path $root "licenses/$installerLicense") -Destination (Join-Path $dist $installerLicense)
$assetNames = @($distribution.setup.name,($distribution.setup.name+'.sha256'),$distribution.portable.name,($distribution.portable.name+'.sha256'),'latest.json','distribution.json','acceptance.json',(Split-Path $notesPath -Leaf),$installerLicense)
# Do not overwrite a release or tag that already exists.
& gh release view $tag -R $repo --json tagName 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { throw "Release already exists: $tag" }
& gh api "repos/$repo/git/ref/tags/$tag" 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) { throw "Tag already exists: $tag" }
$paths = @($assetNames | ForEach-Object { Join-Path $dist $_ })
Invoke-Gh (@('release','create',$tag,'-R',$repo,'--target',$run.head_sha,'--draft','--prerelease','--title',"Moodflow Windows $Version",'--notes-file',$notesPath) + $paths) | Out-Host
$release = @(Get-Json @('api',"repos/$repo/releases?per_page=100") | Where-Object tag_name -ceq $tag)
if ($release.Count -ne 1 -or -not $release[0].draft -or -not $release[0].prerelease) { throw 'Expected an unpublished beta draft.' }
$release = $release[0]
foreach ($file in $paths) {
    $name = Split-Path $file -Leaf
    $asset = @($release.assets | Where-Object name -ceq $name)
    $sha = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($asset.Count -ne 1 -or $asset[0].state -cne 'uploaded' -or $asset[0].size -ne (Get-Item -LiteralPath $file).Length -or $asset[0].digest -cne "sha256:$sha") { throw "Draft asset verification failed: $name" }
}
Invoke-Gh @('release','edit',$tag,'-R',$repo,'--draft=false','--prerelease','--latest=false') | Out-Host
$published = Get-Json @('api',"repos/$repo/releases/tags/$tag")
if ($published.draft -or -not $published.prerelease -or $published.assets.Count -ne $assetNames.Count) { throw 'Published beta metadata differs from the approved candidate.' }
Write-Host "Published $($published.html_url)"
Write-Host "Local assets and evidence: $work"
