# Use the published launcher and its actual ZIP update UI on a fresh CI VM.
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_REPOSITORY -cne 'young8290/Moodflow' -or -not $env:RUNNER_TEMP) { throw 'Isolated Windows CI only.' }
New-Item -ItemType Directory -Path dist -Force | Out-Null
$root=Join-Path $env:RUNNER_TEMP ('Moodflow Portable Update '+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$next=(Get-Content docs/VERSION -Raw).Trim()
if ($next -notmatch '^(\d+\.\d+\.\d+)-beta\.([1-9][0-9]*)$' -or [bigint]$Matches[2] -le 1) { throw 'Expected a later public beta.' }
$old="$($Matches[1])-beta.$([bigint]$Matches[2]-1)"
$hashes=@{}
$checks=[Collections.Generic.List[string]]::new()
$failure=$null
$launcher=$null
$bin=Join-Path $root "Moodflow-$old"
$exe=Join-Path $bin 'wind_portable.exe'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class PortableDesktop {
    [StructLayout(LayoutKind.Sequential)] public struct RECT {public int Left,Top,Right,Bottom;}
    [StructLayout(LayoutKind.Sequential)] public struct POINT {public int X,Y;}
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hwnd,out RECT rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hwnd,ref POINT point);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
    [DllImport("user32.dll")] public static extern void mouse_event(uint flags,uint x,uint y,uint data,UIntPtr extra);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint pid);
}
'@
[PortableDesktop]::SetProcessDPIAware() | Out-Null
function Save-Desktop([string]$Name) {
    $area=[Windows.Forms.SystemInformation]::VirtualScreen
    $bmp=[Drawing.Bitmap]::new($area.Width,$area.Height)
    $graphics=[Drawing.Graphics]::FromImage($bmp)
    try { $graphics.CopyFromScreen($area.Left,$area.Top,0,0,$bmp.Size); $bmp.Save((Join-Path (Resolve-Path dist).Path "portable-upgrade-$Name.png")) } finally { $graphics.Dispose(); $bmp.Dispose() }
}
function Wait-MainWindow($Process) {
    $limit=[DateTime]::UtcNow.AddSeconds(20)
    do { $Process.Refresh(); if($Process.MainWindowHandle -ne [IntPtr]::Zero){return $Process.MainWindowHandle}; Start-Sleep -Milliseconds 200 } while([DateTime]::UtcNow -lt $limit -and -not $Process.HasExited)
    throw 'Portable launcher window not found.'
}
function Click-Relative([IntPtr]$Window,[double]$X,[double]$Y) {
    $rect=[PortableDesktop+RECT]::new()
    $point=[PortableDesktop+POINT]::new()
    if(-not [PortableDesktop]::GetClientRect($Window,[ref]$rect) -or -not [PortableDesktop]::ClientToScreen($Window,[ref]$point)){throw 'Cannot locate launcher client.'}
    [PortableDesktop]::SetForegroundWindow($Window)|Out-Null
    [PortableDesktop]::SetCursorPos(($point.X+[int]($rect.Right*$X)),($point.Y+[int]($rect.Bottom*$Y)))|Out-Null
    [PortableDesktop]::mouse_event(2,0,0,0,[UIntPtr]::Zero)
    [PortableDesktop]::mouse_event(4,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 350
}
function Wait-Dialog([IntPtr]$Main,[int]$OwnerPid) {
    $limit=[DateTime]::UtcNow.AddSeconds(15)
    do {
        $foreground=[PortableDesktop]::GetForegroundWindow()
        [uint32]$owner=0
        [PortableDesktop]::GetWindowThreadProcessId($foreground,[ref]$owner)|Out-Null
        if($foreground -ne [IntPtr]::Zero -and $foreground -ne $Main -and $owner -eq $OwnerPid){return $foreground}
        Start-Sleep -Milliseconds 200
    } while([DateTime]::UtcNow -lt $limit)
    throw 'Expected launcher file/confirmation dialog did not open.'
}
try {
    foreach($version in @($old,$next)) {
        $path=Join-Path $root "Moodflow-Portable-$version.zip"
        $url="https://github.com/young8290/Moodflow/releases/download/v$version/Moodflow-Portable-$version.zip"
        curl.exe -fsSL --retry 2 --max-time 90 -o "$path.sha256" "$url.sha256"
        if ($LASTEXITCODE -ne 0) { throw "Public portable digest download failed: $version" }
        $hash=([IO.File]::ReadAllText("$path.sha256").Trim() -split '\s+')[0]
        curl.exe -fsSL --retry 2 --max-time 90 -o $path $url
        if($LASTEXITCODE -ne 0 -or $hash -notmatch '^[a-f0-9]{64}$' -or (Get-FileHash -LiteralPath $path).Hash -ine $hash){throw "Public ZIP hash mismatch: $version"}
        $hashes[$version]=$hash
    }
    Expand-Archive -LiteralPath (Join-Path $root "Moodflow-Portable-$old.zip") -DestinationPath $root
    foreach($folder in @('userdata','localdata')) {
        $dir=Join-Path $bin $folder
        New-Item -ItemType Directory -Path $dir -Force|Out-Null
        [IO.File]::WriteAllText((Join-Path $dir 'upgrade-marker.txt'),"preserve $folder")
    }
    $launcher=Start-Process -FilePath $exe -WorkingDirectory $bin -PassThru
    $window=Wait-MainWindow $launcher
    Start-Sleep -Seconds 1
    Save-Desktop '1-launcher'
    Click-Relative $window 0.18 0.06
    # The two fixed tabs are at the top; select the deployment page.
    Click-Relative $window 0.25 0.06
    Save-Desktop '2-deployment'
    # Update is the leftmost button on the deployment page.
    Click-Relative $window 0.18 0.50
    $dialog=Wait-Dialog $window $launcher.Id
    Save-Desktop '3-file'
    [Windows.Forms.SendKeys]::SendWait('%n')
    [Windows.Forms.SendKeys]::SendWait((Join-Path $root "Moodflow-Portable-$next.zip"))
    [Windows.Forms.SendKeys]::SendWait('{ENTER}')
    Start-Sleep -Milliseconds 500
    $confirmation=Wait-Dialog $window $launcher.Id
    Save-Desktop '4-confirm'
    [Windows.Forms.SendKeys]::SendWait('{ENTER}')
    $limit=[DateTime]::UtcNow.AddSeconds(60)
    do {
        $core=Get-Process moodflow_core -ErrorAction SilentlyContinue | Where-Object {$_.Path -ieq (Join-Path $bin 'moodflow_core.exe')} | Select-Object -First 1
        $ver=(Get-Item -LiteralPath (Join-Path $bin 'moodflow_core.exe')).VersionInfo.ProductVersion
        if($core -and $ver -eq $next){break}
        Start-Sleep -Milliseconds 400
    } while([DateTime]::UtcNow -lt $limit)
    if(-not $core -or $ver -cne $next){throw 'Portable updater failed to replace and start the new core.'}
    foreach($name in @('moodflow_core.exe','moodflow_hub.exe','wind_setting.exe','wind_portable.exe','moodflow_tsf.dll','moodflow_tsf_x86.dll','moodflow-capture.exe')) {
        if((Get-Item -LiteralPath (Join-Path $bin $name)).VersionInfo.ProductVersion -cne $next){throw "Portable component not upgraded: $name"}
    }
    $checks.Add('portable-ui-upgrades-and-starts-all-new-components')
    foreach($folder in @('userdata','localdata')) {
        if([IO.File]::ReadAllText((Join-Path $bin "$folder/upgrade-marker.txt")) -cne "preserve $folder"){throw "Lost portable $folder data"}
    }
    $checks.Add('portable-update-preserves-existing-data')
    Save-Desktop '5-result'
} catch { $failure=$_.Exception.Message; try{Save-Desktop 'failure'}catch{}; throw } finally {
    if(Test-Path -LiteralPath $exe){try{ $stop=Start-Process -FilePath $exe -ArgumentList '--stop' -WorkingDirectory $bin -PassThru -WindowStyle Hidden; if(-not $stop.WaitForExit(20000)){$stop.Kill()}; $stop.Dispose() }catch{Write-Warning 'Portable fixture cleanup failed.'}}
    if($launcher){if(-not $launcher.HasExited){$launcher.Kill()};$launcher.Dispose()}
    @{oldVersion=$old;newVersion=$next;oldSha256=$hashes[$old];newSha256=$hashes[$next];checks=@($checks);failure=$failure}|ConvertTo-Json -Depth 3|Set-Content -LiteralPath dist/portable-upgrade.json -Encoding utf8
}
