# Only the isolated profile and local synthetic page may receive keyboard input.
param(
    [Parameter(Mandatory)][string]$Fixture,
    [Parameter(Mandatory)][Collections.Generic.List[string]]$Checks
)
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_REPOSITORY -cne 'young8290/Moodflow') {
    throw 'Edge acceptance requires an isolated Windows runner.'
}
$browser=Join-Path ${env:ProgramFiles(x86)} 'Microsoft/Edge/Application/msedge.exe'
if (-not (Test-Path -LiteralPath $browser)) { throw 'Microsoft Edge is required on the test runner.' }
$profile=Join-Path $Fixture 'edge-owned-profile'
$page=Join-Path $Fixture 'synthetic-edge.html'
[IO.File]::WriteAllText($page,@'
<!doctype html>
<html lang="en"><meta charset="utf-8">
<title>Moodflow synthetic Edge page</title>
<label>First field <textarea id="first" autofocus></textarea></label>
<label>Second field <textarea id="second"></textarea></label>
</html>
'@)
$uri=[Uri]::new($page).AbsoluteUri
$info=[Diagnostics.ProcessStartInfo]::new($browser)
$info.UseShellExecute=$false
foreach ($argument in @("--user-data-dir=$profile",'--no-first-run','--no-default-browser-check','--disable-background-networking','--remote-debugging-address=127.0.0.1','--remote-debugging-port=0',"--app=$uri")) {
    $info.ArgumentList.Add($argument)
}
$edge=[Diagnostics.Process]::Start($info)
$client=[Net.WebSockets.ClientWebSocket]::new()
$client.Options.Proxy=$null
$requestId=0
function Read-FixturePage([string]$Expression) {
    $script:requestId++
    $request=@{id=$script:requestId;method='Runtime.evaluate';params=@{expression=$Expression;returnByValue=$true}} | ConvertTo-Json -Depth 4 -Compress
    $data=[ArraySegment[byte]]::new([Text.Encoding]::UTF8.GetBytes($request))
    $budget=[Threading.CancellationTokenSource]::new(5000)
    try {
        $client.SendAsync($data,[Net.WebSockets.WebSocketMessageType]::Text,$true,$budget.Token).GetAwaiter().GetResult() | Out-Null
        $buffer=[ArraySegment[byte]]::new([byte[]]::new(4096))
        $output=[IO.MemoryStream]::new()
        try {
            do {
                $received=$client.ReceiveAsync($buffer,$budget.Token).GetAwaiter().GetResult()
                if ($received.MessageType -ne [Net.WebSockets.WebSocketMessageType]::Text) { throw 'Edge disconnected during the fixture check.' }
                $output.Write($buffer.Array,0,$received.Count)
                if ($output.Length -gt 32768) { throw 'Unexpected Edge DevTools response size.' }
            } until ($received.EndOfMessage)
            $response=[Text.Encoding]::UTF8.GetString($output.ToArray()) | ConvertFrom-Json
            if ($response.id -ne $script:requestId -or $response.error -or $response.result.exceptionDetails) { throw 'Edge DevTools rejected the fixture check.' }
            return $response.result.result.value
        } finally { $output.Dispose() }
    } finally { $budget.Dispose() }
}
function Wait-PageValue([string]$Expression,[string]$Expected) {
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {
        $result=Read-FixturePage $Expression
        if ($result -ceq $Expected) { return }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Edge synthetic page did not report the expected focus and input: $result"
}
try {
    $portFile=Join-Path $profile 'DevToolsActivePort'
    $deadline=[DateTime]::UtcNow.AddSeconds(30)
    do {
        if ($edge.HasExited) { throw 'The isolated Edge process exited.' }
        if (Test-Path -LiteralPath $portFile) {
            $port=Get-Content -LiteralPath $portFile -TotalCount 1
            if ($port -match '^\d{4,5}$') {
                try {
                    $pages=Invoke-RestMethod -Uri "http://127.0.0.1:$port/json/list" -NoProxy -TimeoutSec 2
                    $target=@($pages | Where-Object { $_.type -eq 'page' -and $_.url -ceq $uri } | Select-Object -First 1)
                    if ($target) { break }
                } catch [System.Net.Http.HttpRequestException] { }
            }
        }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not $target) { throw 'The synthetic Edge test page did not expose a DevTools target.' }
    $ws=[Uri]$target[0].webSocketDebuggerUrl
    if ($ws.Scheme -cne 'ws' -or $ws.Host -cne '127.0.0.1' -or $ws.Port -ne [int]$port -or $ws.AbsolutePath -notlike '/devtools/page/*') {
        throw 'Unexpected Edge DevTools address.'
    }
    $budget=[Threading.CancellationTokenSource]::new(5000)
    try { $client.ConnectAsync($ws,$budget.Token).GetAwaiter().GetResult() | Out-Null } finally { $budget.Dispose() }
    do {
        $edge.Refresh()
        $window=$edge.MainWindowHandle
        if ($window -ne [IntPtr]::Zero -and $edge.MainWindowTitle -like '*Moodflow synthetic Edge page*' -and [MoodflowNotepadFixture]::Focus($window)) { break }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($edge.MainWindowTitle -notlike '*Moodflow synthetic Edge page*' -or -not [MoodflowNotepadFixture]::Focus($window)) { throw 'The fixture does not own the active Edge window.' }
    $hr=[MoodflowNotepadFixture]::Activate()
    if ($hr -ne 0) { throw ('Edge session profile activation HRESULT 0x{0:X8}.' -f $hr) }
    [void](Read-FixturePage "document.getElementById('first').focus()")
    Wait-PageValue 'document.hasFocus() && document.activeElement.id' 'first'

    [MoodflowNotepadFixture]::Chord($window,0x77,0x11,0xA0) # Select the configured Pinyin schema.
    Start-Sleep -Milliseconds 1000
    foreach ($letter in 'NIHAO'.ToCharArray()) { [MoodflowNotepadFixture]::Tap($window,[byte]$letter) }
    [MoodflowNotepadFixture]::Tap($window,0x20) # Space commits the first candidate.
    $pinyin=-join ([char]0x4F60,[char]0x597D)
    Wait-PageValue "document.getElementById('first').value" $pinyin
    $Checks.Add('edge-local-textarea-commits-pinyin-via-native-keyboard')

    [MoodflowNotepadFixture]::Tap($window,0x09) # Tab switches the text store.
    Wait-PageValue 'document.hasFocus() && document.activeElement.id' 'second'
    foreach ($letter in 'NIHAO'.ToCharArray()) { [MoodflowNotepadFixture]::Tap($window,[byte]$letter) }
    [MoodflowNotepadFixture]::Tap($window,0x20)
    Wait-PageValue "JSON.stringify([document.getElementById('first').value,document.getElementById('second').value])" ('["'+$pinyin+'","'+$pinyin+'"]')
    $Checks.Add('edge-tab-switches-text-fields-and-both-receive-their-own-commit')
} finally {
    $client.Dispose()
    if (-not $edge.HasExited) { $edge.Kill($true); $edge.WaitForExit(5000) | Out-Null }
    $edge.Dispose()
}
