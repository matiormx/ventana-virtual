# Uso: .\scripts\init-repo.ps1 [-Name ventana-virtual]   (requiere git y "gh auth login")
param([string]$Name = "ventana-virtual")
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")
function Run { & $args[0] $args[1..($args.Count-1)]; if ($LASTEXITCODE -ne 0) { throw "Fallo: $args" } }
if (-not (Test-Path .git)) { Run git init -b main }
Run git add -A
Run git update-index --chmod=+x android-tv/gradlew scripts/init-repo.sh
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { Run git commit -m "Ventana Virtual: version inicial" }
if ((git remote) -contains "origin") { Run git push -u origin main }
else { Run gh repo create $Name --private --source=. --remote=origin --push }
