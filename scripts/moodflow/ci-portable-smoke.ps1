# Exercise the distributed portable launcher in a disposable Windows VM.
param([Parameter(Mandatory)][string]$Dist,[switch]$Notepad,[switch]$Edge)
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_REPOSITORY -cne 'young8290/Moodflow' -or -not $env:RUNNER_TEMP) { throw 'Isolated Windows CI only.' }
if (Get-Process moodflow_core,moodflow_hub,wind_setting,wind_portable -ErrorAction SilentlyContinue) { throw 'Fresh VM required.' }
$distPath=(Resolve-Path -LiteralPath $Dist).Path
$expected=Get-Content -LiteralPath (Join-Path $distPath 'distribution.json') -Raw | ConvertFrom-Json
$name="Moodflow-Portable-$($expected.version).zip"
if ($expected.portable.name -cne $name) { throw 'Unexpected portable asset name.' }
$archive=Get-Item -LiteralPath (Join-Path $distPath $name)
if ($archive.Length -ne $expected.portable.size -or (Get-FileHash $archive.FullName).Hash -ine $expected.portable.sha256) { throw 'Portable archive hash mismatch.' }
$root=Join-Path $env:RUNNER_TEMP ('Moodflow Portable '+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
Expand-Archive -LiteralPath $archive.FullName -DestinationPath $root
$bin=Join-Path $root "Moodflow-$($expected.version)"
$launcher=Join-Path $bin 'wind_portable.exe'
$marker=Join-Path $bin 'portable_mode'
if (-not (Test-Path -LiteralPath $marker) -or (Test-Path -LiteralPath (Join-Path $bin 'userdata')) -or (Test-Path -LiteralPath (Join-Path $bin 'localdata'))) { throw 'Unexpected portable data layout.' }
$checks=[Collections.Generic.List[string]]::new()
$failure=$null
function Invoke-Launcher([string]$Action) {
    $process=Start-Process -FilePath $launcher -ArgumentList @($Action) -WorkingDirectory $bin -PassThru -WindowStyle Hidden
    try {
        if (-not $process.WaitForExit(45000)) { $process.Kill(); throw "Portable launcher timed out: $Action" }
        if ($process.ExitCode -ne 0) { throw "Portable launcher failed: $Action ($($process.ExitCode))" }
    } finally { $process.Dispose() }
}
function Wait-Owned([string]$File) {
    $target=Join-Path $bin $File
    $deadline=[DateTime]::UtcNow.AddSeconds(35)
    do {
        $found=@(Get-Process -Name ([IO.Path]::GetFileNameWithoutExtension($File)) -ErrorAction SilentlyContinue | Where-Object { $_.Path -ieq $target })
        if ($found.Count -gt 0) { return $found[0] }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Portable process missing: $File"
}
function Assert-Registered([bool]$Present) {
    foreach ($architecture in @('x64','x86')) {
        $view=if($architecture -eq 'x64') {[Microsoft.Win32.RegistryView]::Registry64} else {[Microsoft.Win32.RegistryView]::Registry32}
        $hive=[Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine,$view)
        $key=$hive.OpenSubKey('Software\Classes\CLSID\{EF62EE30-5ECF-413A-A476-48D1F29E827C}\InprocServer32')
        try {
            if ($Present) {
                $dll=Join-Path $bin $(if($architecture -eq 'x64'){'moodflow_tsf.dll'}else{'moodflow_tsf_x86.dll'})
                if ($null -eq $key -or [string]$key.GetValue('') -ine $dll) { throw "Incorrect $architecture portable COM registration." }
            } elseif ($null -ne $key) { throw "$architecture portable COM registration remains." }
        } finally { if($key){$key.Dispose()}; $hive.Dispose() }
    }
}
try {
    Assert-Registered $false
    if ($Notepad -or $Edge) {
        $profile=Join-Path $bin 'userdata'
        New-Item -ItemType Directory -Path $profile | Out-Null
        [IO.File]::WriteAllText((Join-Path $profile 'config.toml'),@'
[schema]
active = "wubi86"
[input.default]
chinese_mode = true
[keys.key_actions]
"ctrl+shift+f8" = "switch_schema:pinyin"
'@)
    }
    Invoke-Launcher '--start'
    $core=Wait-Owned 'moodflow_core.exe'
    $hub=Wait-Owned 'moodflow_hub.exe'
    Assert-Registered $true
    $checks.Add('portable-starts-core-hub-and-registers-both-architectures')
    if ($Notepad -or $Edge) {
        & (Join-Path $PSScriptRoot 'ci-windows-notepad.ps1') -Fixture $root -Checks $checks -Edge:$Edge
    }
    Invoke-Launcher '--settings'
    $hubLog=Join-Path $bin 'localdata/logs/moodflow_hub.0.log'
    $deadline=[DateTime]::UtcNow.AddSeconds(25)
    do {
        $dashboardReady=(Test-Path -LiteralPath $hubLog) -and
            (Select-String -LiteralPath $hubLog -SimpleMatch '窗口已就绪：dashboard' -Quiet)
        if ($dashboardReady) { break }
        Start-Sleep -Milliseconds 250
    } while ([DateTime]::UtcNow -lt $deadline -and -not $hub.HasExited)
    if (-not $dashboardReady -or $hub.HasExited) { throw 'Portable settings did not open the dashboard.' }
    $checks.Add('portable-settings-opens-dashboard')
    $data=Join-Path $bin 'userdata'
    if (-not (Test-Path -LiteralPath $data) -or -not (Test-Path -LiteralPath (Join-Path $bin 'localdata'))) { throw 'Portable data was not created beside the executables.' }
    $sentinel=Join-Path $data 'ci-user-marker.txt'
    [IO.File]::WriteAllText($sentinel,'preserve portable data')
    Invoke-Launcher '--stop'
    foreach ($process in @($core,$hub)) { if (-not $process.WaitForExit(10000)) { throw 'Portable stop left an owned process running.' }; $process.Dispose() }
    Assert-Registered $false
    if ([IO.File]::ReadAllText($sentinel) -cne 'preserve portable data') { throw 'Portable stop modified user data.' }
    $checks.Add('portable-stop-unregisters-and-preserves-user-data')
    Invoke-Launcher '--start'
    $core=Wait-Owned 'moodflow_core.exe'
    $hub=Wait-Owned 'moodflow_hub.exe'
    if ([IO.File]::ReadAllText($sentinel) -cne 'preserve portable data') { throw 'Portable restart modified user data.' }
    Invoke-Launcher '--stop'
    Assert-Registered $false
    $checks.Add('portable-restarts-with-existing-user-data')
} catch { $failure=$_.Exception.Message; throw } finally {
    try { Invoke-Launcher '--stop' } catch { Write-Warning 'Portable cleanup failed.' }
    foreach ($process in Get-Process moodflow_core,moodflow_hub,wind_setting,wind_portable -ErrorAction SilentlyContinue) {
        if ($process.Path -and $process.Path.StartsWith($bin+'\',[StringComparison]::OrdinalIgnoreCase)) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
    }
    @{version=$expected.version;portableSha256=$expected.portable.sha256;checks=@($checks);failure=$failure} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $distPath 'portable-smoke.json') -Encoding utf8
}
