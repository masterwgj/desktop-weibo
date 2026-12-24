param(
    [Parameter(Mandatory = $true)][string]$Exe,
    [Parameter(Mandatory = $true)][string]$Out,
    [string]$ExtraArgs = "",
    [int]$WaitMs = 2600,
    [int]$SettleMs = 600,
    [string]$DataDir = ""
)

Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class WinCap {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT rect);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int cmd);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
}
"@

if (-not $DataDir) {
    $DataDir = Join-Path $env:TEMP ("wbcap_" + [guid]::NewGuid().ToString('N').Substring(0, 10))
}
New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
$argLine = "--data-dir `"$DataDir`" $ExtraArgs"
$p = Start-Process -FilePath $Exe -ArgumentList $argLine -PassThru
$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 80; $i++) {
    Start-Sleep -Milliseconds 100
    $p.Refresh()
    if ($p.HasExited) { break }
    if ($p.MainWindowHandle -ne 0) { $hwnd = $p.MainWindowHandle; break }
}
if ($p.HasExited) { Write-Output "APP_EXITED code=$($p.ExitCode)"; exit 2 }
if ($hwnd -eq [IntPtr]::Zero) { Write-Output "NO_WINDOW"; try { $p.Kill() } catch {}; exit 3 }
Start-Sleep -Milliseconds $WaitMs
[WinCap]::ShowWindow($hwnd, 9) | Out-Null
[WinCap]::BringWindowToTop($hwnd) | Out-Null
[WinCap]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds $SettleMs
$rect = New-Object WinCap+RECT
[WinCap]::GetWindowRect($hwnd, [ref]$rect) | Out-Null
$w = $rect.Right - $rect.Left; $h = $rect.Bottom - $rect.Top
$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rect.Left, $rect.Top, 0, 0, (New-Object System.Drawing.Size($w, $h)))
$outDir = Split-Path -Parent $Out
if ($outDir -and -not (Test-Path $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output "CAPTURED $Out ${w}x${h} hwnd=$hwnd"
try { $p.CloseMainWindow() | Out-Null; if (-not $p.WaitForExit(1200)) { $p.Kill() } } catch { try { $p.Kill() } catch {} }
Start-Sleep -Milliseconds 250