# The shipped settings program checks the real GitHub feed, from a fresh
# portable profile with explicit, synthetic network consent.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_REPOSITORY -cne 'young8290/Moodflow' -or -not $env:RUNNER_TEMP) { throw 'Isolated Windows CI only.' }
$root = Join-Path $env:RUNNER_TEMP ('Moodflow update feed ' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$base = 'https://github.com/young8290/Moodflow/releases/download'
$current = (Get-Content docs/VERSION -Raw).Trim()
if ($current -notmatch '^(\d+\.\d+\.\d+)-beta\.([1-9][0-9]*)$' -or [bigint]$Matches[2] -le 1) { throw 'Expected a later public beta.' }
$older = "$($Matches[1])-beta.$([bigint]$Matches[2]-1)"
$reports = [Collections.Generic.List[object]]::new()
$failure = $null
$process = $null
try {
    foreach ($version in @($older,$current)) {
        $name = "Moodflow-Portable-$version.zip"
        $file = Join-Path $root $name
        $hashFile = "$file.sha256"
        foreach ($asset in @($name,"$name.sha256")) {
            curl.exe --fail --silent --show-error --location --retry 2 --max-time 90 -o (Join-Path $root $asset) "$base/v$version/$asset"
            if ($LASTEXITCODE -ne 0) { throw "Public download failed: $asset" }
        }
        $hash = ([IO.File]::ReadAllText($hashFile).Trim() -split '\s+')[0]
        if ($hash -notmatch '^[0-9a-f]{64}$' -or (Get-FileHash -LiteralPath $file).Hash -ine $hash) { throw 'Portable file hash mismatch.' }
        Expand-Archive -LiteralPath $file -DestinationPath $root
        $bin = Join-Path $root "Moodflow-$version"
        $data = Join-Path $bin 'userdata'
        New-Item -ItemType Directory -Path $data -Force | Out-Null
        # Skipping the current version keeps the old application's check result
        # in its normal diagnostic log without requiring simulated UI clicks.
        [IO.File]::WriteAllText((Join-Path $data 'wind_setting.toml'), "[update]`nnetwork_consent = true`nauto_check = true`nskipped_version = `"$current`"`n[ui]`nwizard_dismissed = true`n")
        $process = Start-Process -FilePath (Join-Path $bin 'wind_setting.exe') -ArgumentList '--force-update-check' -WorkingDirectory $bin -PassThru
        $log = Join-Path $bin 'localdata/logs/wind_setting.1.log'
        $expectedUpdate = if ($version -eq $older) {'true'} else {'false'}
        $pattern = 'local=v?' + [regex]::Escape($version) + ' remote=' + [regex]::Escape($current) + " has_update=$expectedUpdate local_unparsable=false"
        $deadline = [DateTime]::UtcNow.AddSeconds(75)
        do {
            if ($process.HasExited) { throw 'Settings exited before completing its update check.' }
            if (Test-Path -LiteralPath $log) {
                $line = Select-String -LiteralPath $log -Pattern $pattern | Select-Object -Last 1
                if ($line) { break }
                $errorLine = Select-String -LiteralPath $log -Pattern '静默检查更新失败' | Select-Object -Last 1
                if ($errorLine) { throw "Actual settings update check failed: $($errorLine.Line)" }
            }
            Start-Sleep -Milliseconds 300
        } while ([DateTime]::UtcNow -lt $deadline)
        if (-not $line) { throw "Settings did not report the expected version result: $version" }
        $reports.Add(@{local=$version;remote=$current;hasUpdate=($version -eq $older);portableSha256=$hash;log=$line.Line})
        $process.Kill()
        $process.WaitForExit(10000) | Out-Null
        $process.Dispose()
        $process = $null
        $line = $null
    }
} catch { $failure = $_.Exception.Message; throw } finally {
    if ($process) { if (-not $process.HasExited) { $process.Kill() }; $process.Dispose() }
    New-Item -ItemType Directory -Path dist -Force | Out-Null
    @{checks=@($reports);failure=$failure} | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath dist/public-update-check.json -Encoding utf8
}
