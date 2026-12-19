# Validate the exact distribution bytes and metadata before publishing.
param(
    [Parameter(Mandatory)][string]$Dist,
    [Parameter(Mandatory)][string]$Payload,
    [Parameter(Mandatory)][string]$Version
)
$ErrorActionPreference = 'Stop'
$distPath = (Resolve-Path -LiteralPath $Dist).Path
$payloadPath = (Resolve-Path -LiteralPath $Payload).Path
function Verify-Asset([string]$Name) {
    $file = Get-Item -LiteralPath (Join-Path $distPath $Name)
    $digest = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    $sidecar = [IO.File]::ReadAllText($file.FullName + '.sha256').Trim()
    if ($sidecar -cne "$digest  $Name" -or $file.Length -le 0) { throw "Bad asset hash: $Name" }
    return [ordered]@{name=$Name;sha256=$digest;size=$file.Length}
}
$setup = Verify-Asset "Moodflow-Setup-$Version.exe"
$portable = Verify-Asset "Moodflow-Portable-$Version.zip"
$metadata = Get-Content -LiteralPath (Join-Path $distPath 'latest.json') -Raw | ConvertFrom-Json
$prefix = "https://github.com/young8290/Moodflow/releases/download/v$Version"
if ($metadata.version -cne $Version -or $metadata.tag -cne "v$Version" -or $metadata.channel -cne 'stable' -or
    $metadata.exeUrl -cne "$prefix/$($setup.name)" -or $metadata.sha256 -cne $setup.sha256 -or
    $metadata.size -ne $setup.size -or $metadata.releaseNotesUrl -cne "$prefix/Moodflow-$Version-Release.md") { throw 'Update manifest does not identify this setup.' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $distPath $portable.name))
$files = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::OrdinalIgnoreCase)
try {
    $root = "Moodflow-$Version/"
    foreach ($entry in $zip.Entries) {
        $name = $entry.FullName.Replace('\','/')
        if ($name.EndsWith('/')) { continue }
        if (-not $name.StartsWith($root,[StringComparison]::Ordinal)) { throw "Invalid archive root: $name" }
        $relative = $name.Substring($root.Length)
        if ($relative -match '(^|/)(\.\.?|userdata|localdata|secrets\.toml|secrets\.bin)($|/)' -or $relative.Contains(':')) { throw "Unsafe portable entry: $relative" }
        if ($files.ContainsKey($relative)) { throw "Duplicate portable entry: $relative" }
        $stream = $entry.Open()
        try { $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($stream)).ToLowerInvariant() } finally { $stream.Dispose() }
        $files.Add($relative,$hash)
    }
} finally { $zip.Dispose() }
if (-not $files.Remove('portable_mode')) { throw 'Missing portable marker.' }
foreach ($file in Get-ChildItem -LiteralPath $payloadPath -File -Recurse) {
    $relative = [IO.Path]::GetRelativePath($payloadPath,$file.FullName).Replace('\','/')
    if ($relative -eq 'portable_mode') { throw 'Unexpected portable marker in shared build.' }
    if (-not $files.ContainsKey($relative) -or $files[$relative] -ne (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()) { throw "Portable content mismatch: $relative" }
    $files.Remove($relative) | Out-Null
}
if ($files.Count -ne 0) { throw 'Portable archive contains unexpected files.' }
$signature = (Get-AuthenticodeSignature -LiteralPath (Join-Path $distPath $setup.name)).Status.ToString()
$record = [ordered]@{version=$Version;commit=$env:GITHUB_SHA;setup=$setup;portable=$portable;setupSignature=$signature;portablePayloadVerified=$true}
$record | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $distPath 'distribution.json') -Encoding utf8
Write-Host 'Distribution files, hashes, update metadata and portable payload match.'
