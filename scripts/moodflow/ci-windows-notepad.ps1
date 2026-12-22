# Runs only from the portable smoke on an isolated Windows CI desktop.
param(
    [Parameter(Mandatory)][string]$Fixture,
    [Parameter(Mandatory)][Collections.Generic.List[string]]$Checks,
    [switch]$Edge
)
$ErrorActionPreference='Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_REPOSITORY -cne 'young8290/Moodflow') {
    throw 'Notepad acceptance requires an isolated Windows runner.'
}
if (Get-Process -Name notepad -ErrorAction SilentlyContinue) { throw 'The fixture must own the only Notepad process.' }

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using System.Threading;

public static class MoodflowNotepadFixture {
    [ComImport, Guid("71c6e74c-0f28-11d8-a82a-00065b84435c"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    private interface IProfileManager {
        [PreserveSig] int ActivateProfile(uint type, ushort lang, ref Guid clsid, ref Guid profile, IntPtr layout, uint flags);
    }

    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
    [DllImport("user32.dll")] private static extern bool AttachThreadInput(uint current, uint target, bool attach);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern void keybd_event(byte key, byte scan, uint flags, UIntPtr extra);
    [DllImport("kernel32.dll")] private static extern uint GetCurrentThreadId();

    public static int Activate() {
        var manager = (IProfileManager)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("33c53a50-f456-4884-b049-85fd643ecfed"), true));
        try {
            var clsid = new Guid("EF62EE30-5ECF-413A-A476-48D1F29E827C");
            var profile = new Guid("EF62EE31-5ECF-413A-A476-48D1F29E827C");
            const uint inputProcessor = 1;
            const uint forSession = 0x20000000;
            const uint enableProfile = 1;
            const uint useRequestedLanguage = 4;
            return manager.ActivateProfile(inputProcessor, 0x0804, ref clsid, ref profile, IntPtr.Zero, forSession | enableProfile | useRequestedLanguage);
        } finally { Marshal.ReleaseComObject(manager); }
    }

    public static bool Focus(IntPtr window) {
        uint ignored;
        var foreground = GetWindowThreadProcessId(GetForegroundWindow(), out ignored);
        var current = GetCurrentThreadId();
        var attached = foreground != 0 && foreground != current && AttachThreadInput(current, foreground, true);
        try { SetForegroundWindow(window); }
        finally { if (attached) AttachThreadInput(current, foreground, false); }
        return GetForegroundWindow() == window;
    }

    public static void Chord(IntPtr owner, byte key, params byte[] modifiers) {
        EnsureForeground(owner);
        foreach (byte modifier in modifiers) keybd_event(modifier, 0, 0, UIntPtr.Zero);
        try { Tap(owner, key); }
        finally {
            for (var i = modifiers.Length - 1; i >= 0; i--) keybd_event(modifiers[i], 0, 2, UIntPtr.Zero);
        }
    }

    public static void Tap(IntPtr owner, byte key) {
        EnsureForeground(owner);
        keybd_event(key, 0, 0, UIntPtr.Zero);
        keybd_event(key, 0, 2, UIntPtr.Zero);
        Thread.Sleep(95);
    }

    private static void EnsureForeground(IntPtr owner) {
        if (GetForegroundWindow() != owner) throw new InvalidOperationException("Notepad no longer owns the foreground");
    }
}
'@

$file=Join-Path $Fixture 'synthetic-notepad.txt'
# Seed the encoding and an existing filename so Ctrl+S writes to the owned fixture.
[IO.File]::WriteAllText($file,'',[Text.UTF8Encoding]::new($true))
$control=0x11
$leftShift=0xA0
$space=0x20
$comma=0xBC
$backspace=0x08
function Send-Letters([string]$Value) {
    foreach ($letter in $Value.ToUpperInvariant().ToCharArray()) {
        [MoodflowNotepadFixture]::Tap($window,[byte]$letter)
    }
}
function Assert-Saved([string]$Expected,[string]$Scenario,[switch]$OptionalTrailingSpace) {
    [MoodflowNotepadFixture]::Chord($window,0x53,$control) # Ctrl+S
    $deadline=[DateTime]::UtcNow.AddSeconds(8)
    do {
        $actual=[IO.File]::ReadAllText($file)
        if ($OptionalTrailingSpace) { $actual=$actual.TrimEnd(' ',[char]0x3000) }
        if ($actual -ceq $Expected) { return }
        Start-Sleep -Milliseconds 200
    } while ([DateTime]::UtcNow -lt $deadline)
    $codepoints=($actual.ToCharArray() | ForEach-Object { '{0:X4}' -f [int]$_ }) -join ' '
    throw "Notepad did not persist $Scenario (synthetic code points: $codepoints)."
}
$notepad=Start-Process -FilePath (Join-Path $env:WINDIR 'System32/notepad.exe') -ArgumentList ('"'+$file+'"') -PassThru
try {
    $deadline=[DateTime]::UtcNow.AddSeconds(15)
    do {
        $notepad.Refresh()
        if ($notepad.HasExited) { throw 'The classic Server Notepad process did not own the document.' }
        $window=$notepad.MainWindowHandle
        if ($window -ne [IntPtr]::Zero -and $notepad.MainWindowTitle -like 'synthetic-notepad*' -and [MoodflowNotepadFixture]::Focus($window)) { break }
        Start-Sleep -Milliseconds 150
    } while ([DateTime]::UtcNow -lt $deadline)
    if ($window -eq [IntPtr]::Zero -or $notepad.MainWindowTitle -notlike 'synthetic-notepad*' -or -not [MoodflowNotepadFixture]::Focus($window)) {
        throw 'Unable to focus the owned Notepad document.'
    }
    $hr=[MoodflowNotepadFixture]::Activate()
    if ($hr -ne 0) { throw ('Moodflow session profile activation HRESULT 0x{0:X8}.' -f $hr) }
    $Checks.Add('notepad-selects-packaged-moodflow-session-profile')
    Start-Sleep -Milliseconds 1800
    Send-Letters 'gggg'
    Start-Sleep -Milliseconds 450
    [MoodflowNotepadFixture]::Tap($window,$space)
    Start-Sleep -Milliseconds 450
    Assert-Saved ([string][char]0x738B) 'the expected Wubi character' -OptionalTrailingSpace
    $Checks.Add('notepad-saves-wubi-character-entered-through-native-keyboard')

    [MoodflowNotepadFixture]::Chord($window,0x41,$control) # Ctrl+A
    [MoodflowNotepadFixture]::Tap($window,$backspace)
    [MoodflowNotepadFixture]::Chord($window,0x77,$control,$leftShift) # Ctrl+Shift+F8
    Start-Sleep -Milliseconds 1000
    Send-Letters 'nihao'
    [MoodflowNotepadFixture]::Tap($window,$space)
    Start-Sleep -Milliseconds 350
    [MoodflowNotepadFixture]::Tap($window,$comma)
    $pinyin=-join ([char]0x4F60,[char]0x597D,[char]0xFF0C) # 你好，
    Assert-Saved $pinyin 'the Pinyin phrase and Chinese comma after switching schemas'
    $Checks.Add('notepad-switches-into-pinyin-and-saves-chinese-punctuation')

    [MoodflowNotepadFixture]::Tap($window,$leftShift)
    Send-Letters 'abc'
    [MoodflowNotepadFixture]::Tap($window,$comma)
    Assert-Saved ($pinyin+'abc,') 'Chinese text followed by halfwidth English text and comma'
    $Checks.Add('notepad-switches-to-english-with-original-chinese-text-intact')
} finally {
    if (-not $notepad.HasExited) { $notepad.Kill(); $notepad.WaitForExit(5000) | Out-Null }
    $notepad.Dispose()
}

if ($Edge) {
    & (Join-Path $PSScriptRoot 'ci-windows-edge.ps1') -Fixture $Fixture -Checks $Checks
}
