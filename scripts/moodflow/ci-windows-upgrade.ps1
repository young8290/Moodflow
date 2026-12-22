# Upgrade the published Windows beta in-place using the same installer arguments
# the settings application uses. Only run on a disposable Windows Actions VM.
param([Parameter(Mandatory)][string]$Dist)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_REPOSITORY -cne 'young8290/Moodflow' -or -not $env:RUNNER_TEMP) { throw 'Isolated Windows CI only.' }
$distPath = (Resolve-Path -LiteralPath $Dist).Path
$candidate = Get-Content -LiteralPath (Join-Path $distPath 'distribution.json') -Raw | ConvertFrom-Json
$previousVersion = '0.124.1-beta.3'
$previousHash = 'c47c3fb4d02f7f596f68d5aa0aa598122fd2f82eb925aaa90c6d906b3f4b0235'
if ($candidate.version -notmatch '^([0-9]+\.[0-9]+\.[0-9]+)-beta\.([1-9][0-9]*)$') { throw 'Expected a numbered beta candidate.' }
$candidateCore=[version]$Matches[1]
$candidateBeta=[bigint]$Matches[2]
if ($candidateCore -lt [version]'0.124.1' -or ($candidateCore -eq [version]'0.124.1' -and $candidateBeta -le 3)) { throw 'Expected a later beta candidate.' }
$nextSetup = Join-Path $distPath $candidate.setup.name
if ((Get-FileHash -LiteralPath $nextSetup).Hash -ine $candidate.setup.sha256) { throw 'Candidate setup hash mismatch.' }
$root = Join-Path $env:RUNNER_TEMP ('Moodflow 跨版本升级 ' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$install = Join-Path $root '应用目录'
$data = Join-Path $root '自定义资料'
$oldSetup = Join-Path $root "Moodflow-Setup-$previousVersion.exe"
$local = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'Moodflow'
$profile = Join-Path $local 'datadir.conf'
$failure = $null
$finishWarning = $null
$checks = [Collections.Generic.List[string]]::new()
$components = @('moodflow_core.exe','moodflow_hub.exe','wind_setting.exe','wind_portable.exe','moodflow_tsf.dll','moodflow_tsf_x86.dll','moodflow-capture.exe')

function Invoke-Setup([string]$Path,[string[]]$Arguments) {
    $quiet = $Arguments -contains '--quiet'
    $process = if ($quiet) {
        Start-Process -FilePath $Path -ArgumentList $Arguments -PassThru
    } else {
        Start-Process -FilePath $Path -ArgumentList $Arguments -PassThru -WindowStyle Hidden
    }
    try {
        if (-not $process.WaitForExit(120000)) {
            $log = Join-Path $env:TEMP 'Moodflow-install.log'
            if ($quiet -and (Test-Path -LiteralPath $log)) {
                $lines = @(Get-Content -LiteralPath $log)
                $start = $lines.Count - 1
                while ($start -ge 0 -and $lines[$start] -notmatch '=== 安装开始 ===') { $start-- }
                if ($start -ge 0) {
                    $tail = $lines[$start..($lines.Count-1)]
                    # The documented quiet wizard deliberately stays open after
                    # success if cleanup requires a reboot or a runtime is missing.
                    if (($tail -match '=== 安装完成（有文件待重启后清理）===') -and -not ($tail -match '仍缺少运行环境|=== 安装失败')) {
                        $script:finishWarning = 'reboot-required'
                        $process.Refresh()
                        if ($process.MainWindowHandle -eq [IntPtr]::Zero -or -not $process.CloseMainWindow() -or -not $process.WaitForExit(10000)) { throw 'Completed reboot prompt could not close normally.' }
                    }
                }
            }
            if (-not $process.HasExited) { $process.Kill(); throw 'Installer failed to finish.' }
        }
        if ($process.ExitCode -ne 0) { throw "Installer returned $($process.ExitCode)." }
    } finally { $process.Dispose() }
}
function Stop-Owned {
    foreach ($process in Get-Process moodflow_core,moodflow_hub,wind_setting,wind_portable -ErrorAction SilentlyContinue) {
        if ($process.Path -and $process.Path.StartsWith($install+'\',[StringComparison]::OrdinalIgnoreCase)) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
    }
}
function Assert-Version([string]$Version) {
    foreach ($name in $components) {
        $file = Get-Item -LiteralPath (Join-Path $install $name)
        if ($file.VersionInfo.ProductVersion -cne $Version) { throw "Incorrect product version: $name ($($file.VersionInfo.ProductVersion))" }
    }
}
try {
    if (Test-Path -LiteralPath $profile) { throw 'Expected a fresh Windows profile.' }
    $url = "https://github.com/young8290/Moodflow/releases/download/v$previousVersion/Moodflow-Setup-$previousVersion.exe"
    curl.exe --fail --silent --show-error --location --retry 2 --max-time 120 -o $oldSetup $url
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $oldSetup).Hash -ine $previousHash) { throw 'Public beta download verification failed.' }
    Invoke-Setup $oldSetup @('--silent','--dir',('"'+$install+'"'),'--datadir',('"'+$data+'"'))
    Assert-Version $previousVersion
    Stop-Owned
    $before = [IO.File]::ReadAllText($profile)
    if ($before.Trim() -ine $data) { throw 'Old install did not retain its custom data path.' }
    $checks.Add('published-beta-installs-with-custom-data-path')
    $markers = @($data) + @('hub','capsule','vault','capture','workspace','sync' | ForEach-Object { Join-Path $local $_ })
    foreach ($dir in $markers) {
        New-Item -ItemType Directory -Force -Path $dir | Out-Null
        [IO.File]::WriteAllText((Join-Path $dir 'upgrade-marker.txt'),"preserve:$dir")
    }
    # Same --quiet --dir contract as the settings app's update::install::build_args.
    Invoke-Setup $nextSetup @('--quiet','--dir',('"'+$install+'"'))
    Assert-Version $candidate.version
    if ([IO.File]::ReadAllText($profile) -cne $before) { throw 'Upgrade changed the custom data path.' }
    foreach ($dir in $markers) {
        if ([IO.File]::ReadAllText((Join-Path $dir 'upgrade-marker.txt')) -cne "preserve:$dir") { throw 'User data changed during upgrade.' }
    }
    $checks.Add('quiet-upgrade-replaces-all-components-and-preserves-data')
    foreach ($architecture in @('x64','x86')) {
        $view = if ($architecture -eq 'x64') { [Microsoft.Win32.RegistryView]::Registry64 } else { [Microsoft.Win32.RegistryView]::Registry32 }
        $hive = [Microsoft.Win32.RegistryKey]::OpenBaseKey([Microsoft.Win32.RegistryHive]::LocalMachine,$view)
        $key = $hive.OpenSubKey('Software\Classes\CLSID\{EF62EE30-5ECF-413A-A476-48D1F29E827C}\InprocServer32')
        try {
            if (-not $key) { throw "Missing $architecture registration after upgrade." }
            $source = Join-Path $install $(if ($architecture -eq 'x64') {'moodflow_tsf.dll'} else {'moodflow_tsf_x86.dll'})
            if ((Get-FileHash -LiteralPath ([string]$key.GetValue(''))).Hash -ine (Get-FileHash -LiteralPath $source).Hash) { throw "Outdated $architecture COM server." }
        } finally { if ($key) {$key.Dispose()}; $hive.Dispose() }
    }
    $checks.Add('both-registered-com-servers-match-upgraded-payload')
    Stop-Owned
    Invoke-Setup (Join-Path $install 'uninstall.exe') @('--silent')
    foreach ($dir in $markers) {
        if ([IO.File]::ReadAllText((Join-Path $dir 'upgrade-marker.txt')) -cne "preserve:$dir") { throw 'Uninstall after upgrade lost user data.' }
    }
    $checks.Add('uninstall-after-upgrade-preserves-data')
} catch { $failure=$_.Exception.Message; throw } finally {
    Stop-Owned
    foreach ($name in @('Moodflow-install.log','Moodflow-uninstall.log','moodflow_installer_args.log')) {
        $log = Join-Path $env:TEMP $name
        if (Test-Path -LiteralPath $log) { Copy-Item -LiteralPath $log -Destination $distPath }
    }
    @{previousVersion=$previousVersion;previousSha256=$previousHash;version=$candidate.version;setupSha256=$candidate.setup.sha256;checks=@($checks);finishWarning=$finishWarning;failure=$failure} | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath (Join-Path $distPath 'windows-upgrade.json') -Encoding utf8
}
