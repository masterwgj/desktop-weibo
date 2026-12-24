param([string]$Exe, [string]$OutDir)

if (-not $Exe) { $Exe = Join-Path $PSScriptRoot "..\csharp\publish\DesktopWeibo.exe" }
if (-not $OutDir) { $OutDir = Join-Path $PSScriptRoot "..\docs\screenshots\csharp" }
$Exe = (Resolve-Path $Exe).Path
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$shots = @(
    @{ name = "01-home-light";        args = "--auto-login --theme light --page home" },
    @{ name = "02-search-ninegrid";   args = "--auto-login --theme light --search `"九张图`"" },
    @{ name = "03-compose-images";    args = "--auto-login --theme light --open-composer images" },
    @{ name = "04-compose-schedule";  args = "--auto-login --theme light --open-composer schedule" },
    @{ name = "05-detail";            args = "--auto-login --theme light --open-detail p01" },
    @{ name = "06-home-dark";         args = "--auto-login --theme dark --page home" },
    @{ name = "07-compose-dark";      args = "--auto-login --theme dark --open-composer images" },
    @{ name = "08-classic-home";      args = "--auto-login --theme classic --page home" },
    @{ name = "09-classic-compose";   args = "--auto-login --theme classic --open-composer simple" },
    @{ name = "10-hot";               args = "--auto-login --theme light --page hot" },
    @{ name = "11-messages";          args = "--auto-login --theme light --page messages" },
    @{ name = "12-profile";           args = "--auto-login --theme light --page profile" },
    @{ name = "13-drafts";            args = "--auto-login --theme light --page drafts" },
    @{ name = "14-search";            args = "--auto-login --theme light --search `"咖啡`"" },
    @{ name = "15-settings";          args = "--auto-login --theme light --open-modal settings" },
    @{ name = "16-about";             args = "--auto-login --theme classic --open-modal about" },
    @{ name = "17-login";             args = "--login --theme light" },
    @{ name = "18-later";             args = "--auto-login --theme light --page later" },
    @{ name = "19-favorites";         args = "--auto-login --theme light --page favorites" },
    @{ name = "20-dark-detail";       args = "--auto-login --theme dark --open-detail p30" },
    @{ name = "21-following-groups";  args = "--auto-login --theme light --page following" },
    @{ name = "22-group-tech";        args = "--auto-login --theme light --page group --group tech" },
    @{ name = "23-home-with-delete";  args = "--auto-login --theme light --page home" },
    @{ name = "24-ai-settings";       args = "--auto-login --theme light --open-modal ai --ai-base https://api.deepseek.com/v1 --ai-model deepseek-chat --ai-key sk-demo-not-a-real-key" },
    @{ name = "25-detail-ai-actions"; args = "--auto-login --theme light --open-detail p01" },
    @{ name = "26-classic-following"; args = "--auto-login --theme classic --page following" },
    @{ name = "27-dark-ai-settings";  args = "--auto-login --theme dark --open-modal ai --ai-base https://api.deepseek.com/v1 --ai-model deepseek-chat --ai-key sk-demo-not-a-real-key" }
)

$ok = 0; $fail = 0
foreach ($s in $shots) {
    $out = Join-Path $OutDir ($s.name + ".png")
    $dd = Join-Path $env:TEMP ("wbcs_" + $s.name)
    Remove-Item -Recurse -Force $dd -ErrorAction SilentlyContinue
    Remove-Item $out -ErrorAction SilentlyContinue
    $argLine = "--data-dir `"$dd`" --shot `"$out`" --shot-delay 1300 $($s.args)"
    $p = Start-Process -FilePath $Exe -ArgumentList $argLine -PassThru
    if (-not $p.WaitForExit(25000)) { try { $p.Kill() } catch {}; Write-Output "TIMEOUT $($s.name)"; $fail++; continue }
    if (Test-Path $out) { $len = (Get-Item $out).Length; Write-Output "OK $($s.name) ($([math]::Round($len/1KB)) KB)"; $ok++ }
    else { Write-Output "FAIL $($s.name) exit=$($p.ExitCode)"; $fail++ }
    Remove-Item -Recurse -Force $dd -ErrorAction SilentlyContinue
}
Write-Output "DONE ok=$ok fail=$fail"