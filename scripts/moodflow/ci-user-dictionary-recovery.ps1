# Test only the candidate package and synthetic files on a disposable Windows runner.
param([Parameter(Mandatory)][string]$Payload)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
if ($env:GITHUB_ACTIONS -cne 'true' -or $env:RUNNER_OS -cne 'Windows' -or
    $env:GITHUB_REPOSITORY -cne 'young8290/Moodflow' -or -not $env:RUNNER_TEMP) {
    throw 'Dictionary recovery acceptance requires an isolated Windows runner.'
}
$root=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../..')).Path
$payloadDir=(Resolve-Path -LiteralPath $Payload).Path
if ($payloadDir -ine (Join-Path $root 'build')) { throw 'Use the verified build payload.' }
if (Get-Process moodflow_core,moodflow_hub -ErrorAction SilentlyContinue) { throw 'Fresh runner required.' }

$fixture=Join-Path $env:RUNNER_TEMP ('Moodflow 词库恢复 '+[guid]::NewGuid().ToString('N'))
$bin=Join-Path $fixture 'bin'
New-Item -ItemType Directory -Path $bin | Out-Null
Get-ChildItem -LiteralPath $payloadDir | Copy-Item -Destination $bin -Recurse
$data=Join-Path $bin 'userdata'
New-Item -ItemType Directory -Path $data -Force | Out-Null
[IO.File]::WriteAllText((Join-Path $bin 'portable_mode'),'')
[IO.File]::WriteAllText((Join-Path $data 'config.toml'),"[moodflow]`nenabled = false`nhub_autostart = false`n")
$source=Join-Path $data 'userdata.redb'
$recovered=Join-Path $fixture '恢复副本.zip'
$sourceCopy=Join-Path $fixture '原库副本.redb'
$wordFile=Join-Path $fixture 'synthetic.wdict'
$word='词库恢复验收样本'
[IO.File]::WriteAllText($wordFile,"moodflow_dict:`n  version: 1`n  sections:`n    phrases:`n      columns: [code, text, weight, position, enabled]`n`n--- !phrases`nmfrecovery`t$word`t100`t0`ttrue`n")
$coreExe=Join-Path $bin 'moodflow_core.exe'
$coreHash=(Get-FileHash -LiteralPath $coreExe -Algorithm SHA256).Hash.ToLowerInvariant()
$cli=Join-Path $bin 'moodflow_cli.bat'
$core=$null
$checks=[Collections.Generic.List[string]]::new()
$failure=$null

function Invoke-FixtureCli([string[]]$CliArgs,[int]$Expected=0) {
    # Keep the GUI-subsystem core's stdout attached to the test's redirected pipe.
    $env:MOODFLOW_INPUT_CLI_PIPED='1'
    try { $output=& $cli @CliArgs 2>&1 } finally { Remove-Item Env:MOODFLOW_INPUT_CLI_PIPED }
    if ($LASTEXITCODE -ne $Expected) { throw "CLI $($CliArgs[0..1] -join ' ') returned $LASTEXITCODE, expected $Expected. $output" }
    return ($output -join "`n")
}
function Start-FixtureCore {
    $script:core=Start-Process -FilePath $coreExe -WorkingDirectory $bin -WindowStyle Hidden -PassThru
    $deadline=[DateTime]::UtcNow.AddSeconds(30)
    do {
        if ($script:core.HasExited) { throw 'Synthetic core exited on startup.' }
        # This command only succeeds once the real private RPC is ready.
        $probe=Join-Path $fixture 'readiness.wdict'
        $null=& $cli phrase export $probe 2>&1
        if ($LASTEXITCODE -eq 0) { return }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw 'Packaged core private RPC did not become ready.'
}
function Stop-FixtureCore {
    if ($null -eq $script:core) { return }
    try {
        if (-not $script:core.HasExited) { $script:core.Kill($true) }
        if (-not $script:core.WaitForExit(10000)) { throw 'Synthetic core did not stop.' }
    } finally {
        $script:core.Dispose()
        $script:core=$null
    }
}

try {
    Start-FixtureCore
    $null=Invoke-FixtureCli @('phrase','import',$wordFile)
    $export=Join-Path $fixture 'before.wdict'
    $null=Invoke-FixtureCli @('phrase','export',$export)
    if (-not ([IO.File]::ReadAllText($export).Contains($word))) { throw 'The synthetic phrase was not saved.' }
    Stop-FixtureCore
    Copy-Item -LiteralPath $source -Destination $sourceCopy
    $before=(Get-FileHash -LiteralPath $sourceCopy).Hash
    $null=Invoke-FixtureCli @('backup','recover',$sourceCopy,$recovered)
    if ($before -ne (Get-FileHash -LiteralPath $sourceCopy).Hash) { throw 'Offline export changed the source database.' }
    $receipt=Invoke-FixtureCli @('backup','inspect',$recovered)
    if ($receipt -notmatch '\bbackup\b' -or $receipt -notmatch '\bphrase\b') { throw 'Offline inspection did not list the exported phrase domain.' }
    $checks.Add('packaged-cli-offline-recovery-and-offline-inspect')

    $outputHash=(Get-FileHash -LiteralPath $recovered).Hash
    $null=Invoke-FixtureCli @('backup','recover',$sourceCopy,$recovered) 1
    if ($outputHash -ne (Get-FileHash -LiteralPath $recovered).Hash) { throw 'Recovery overwrote an existing export.' }
    $checks.Add('packaged-cli-recovery-refuses-to-overwrite-existing-export')

    Move-Item -LiteralPath $source -Destination (Join-Path $fixture 'preserved-original.redb')
    [IO.File]::WriteAllBytes($source,[byte[]]@(77,111,111,100,102,108,111,119))
    $corruptHash=(Get-FileHash -LiteralPath $source).Hash
    $failedOutput=Join-Path $fixture 'corrupt.zip'
    $null=Invoke-FixtureCli @('backup','recover',$source,$failedOutput) 1
    if ((Test-Path -LiteralPath $failedOutput) -or $corruptHash -ne (Get-FileHash -LiteralPath $source).Hash) { throw 'Corrupt input changed or produced an incomplete bundle.' }
    Move-Item -LiteralPath $source -Destination (Join-Path $fixture 'preserved-corrupt.redb')
    $checks.Add('packaged-cli-preserves-corrupt-source-and-publishes-no-partial-export')

    Start-FixtureCore
    $null=Invoke-FixtureCli @('backup','restore',$recovered)
    Stop-FixtureCore
    Start-FixtureCore
    $roundtrip=Join-Path $fixture 'restored.wdict'
    $null=Invoke-FixtureCli @('phrase','export',$roundtrip)
    if (-not ([IO.File]::ReadAllText($roundtrip).Contains($word))) { throw 'Restored phrase did not survive restart.' }
    $checks.Add('packaged-cli-restores-synthetic-phrase-in-fresh-database-and-restarts')
} catch {
    $failure=$_.Exception.Message
    throw
} finally {
    Stop-FixtureCore
    $dist=Join-Path $root 'dist'
    New-Item -ItemType Directory -Path $dist -Force | Out-Null
    $packageRun=if ($env:MF_RECOVERY_PACKAGE_RUN) { $env:MF_RECOVERY_PACKAGE_RUN } else { $env:GITHUB_RUN_ID }
    [ordered]@{packageRun=$packageRun;coreSha256=$coreHash;checks=@($checks.ToArray());failure=$failure} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dist 'user-dictionary-recovery.json') -Encoding utf8
}
