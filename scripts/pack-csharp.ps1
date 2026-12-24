# 打包 C# 单文件版的资源束：assets/ + data/demo.json -> csharp\Resources\bundle.zip（发布时被嵌入 exe）
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$stage = Join-Path $env:TEMP "wb_cs_bundle"
$zip = Join-Path $root "csharp\Resources\bundle.zip"
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path $stage, (Split-Path $zip) | Out-Null
Copy-Item -Recurse (Join-Path $root "assets") (Join-Path $stage "assets")
New-Item -ItemType Directory -Force -Path (Join-Path $stage "data") | Out-Null
Copy-Item (Join-Path $root "data\demo.json") (Join-Path $stage "data\demo.json")
Remove-Item $zip -ErrorAction SilentlyContinue
Compress-Archive -Path (Join-Path $stage "*") -DestinationPath $zip -CompressionLevel Optimal
$len = (Get-Item $zip).Length
Write-Output "bundle.zip -> $zip ($([math]::Round($len/1KB)) KB)"
Remove-Item -Recurse -Force $stage -ErrorAction SilentlyContinue