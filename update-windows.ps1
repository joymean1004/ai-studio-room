# AI STUDIO auto-update for Windows: download the latest version from GitHub and copy it here.
# Your records are safe: they live in the browser and in the encrypted vault, not in these files.
$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
if (Test-Path (Join-Path $dir '.git')) {
  if (Get-Command git -ErrorAction SilentlyContinue) {
    # Windows PowerShell 5.1 turns git's stderr into an error under 'Stop', so relax it here and judge by the exit code
    $ErrorActionPreference = 'Continue'
    git -C $dir pull --ff-only -q 2>$null
    if ($LASTEXITCODE -eq 0) { Write-Host '  Updated to the latest version (git).' }
    else { Write-Host '  Could not update (git). Starting the current version.' }
  }
  exit 0
}
$tmp = Join-Path $env:TEMP ('ai-studio-update-' + [guid]::NewGuid().ToString('N'))
try {
  New-Item -ItemType Directory -Path $tmp | Out-Null
  $zip = Join-Path $tmp 'main.zip'
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 -Uri 'https://github.com/joymean1004/ai-studio-room/archive/refs/heads/main.zip' -OutFile $zip
  Expand-Archive -Path $zip -DestinationPath $tmp -Force
  $src = Get-ChildItem -Path $tmp -Directory | Select-Object -First 1
  if (-not $src -or -not (Test-Path (Join-Path $src.FullName 'index.html'))) { throw 'bad download' }
  # Copy everything except the running start file (it is swapped in on the next start).
  robocopy $src.FullName $dir /E /NFL /NDL /NJH /NJS /NP /R:1 /W:1 /XF start-windows.bat | Out-Null
  if ($LASTEXITCODE -ge 8) { throw 'copy failed' }
  $newBat = Join-Path $src.FullName 'start-windows.bat'
  $curBat = Join-Path $dir 'start-windows.bat'
  if ((Test-Path $newBat) -and ((Get-FileHash $newBat).Hash -ne (Get-FileHash $curBat).Hash)) {
    Copy-Item $newBat (Join-Path $dir 'start-windows.bat.new') -Force
  }
  Write-Host '  Updated to the latest version.'
} catch {
  Write-Host '  Could not check for updates (no internet?). Starting the current version.'
} finally {
  Remove-Item -Path $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
exit 0
