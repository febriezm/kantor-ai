# Script Sinkronisasi Global Plugin Aurora Team
$sourceDir = (Resolve-Path "$PSScriptRoot\..").Path
$targetDir = "$env:USERPROFILE\.gemini\config\plugins\aurora-team"

Write-Host "Menyinkronkan plugin aurora-team dari $sourceDir ke $targetDir..." -ForegroundColor Cyan

# Pastikan folder tujuan ada
New-Item -ItemType Directory -Force -Path $targetDir | Out-Null

# Salin berkas utama
Copy-Item -Force "$sourceDir\plugin.json" "$targetDir\"
Copy-Item -Force "$sourceDir\README.md" "$targetDir\"

# Salin direktori komponen
if (Test-Path "$sourceDir\assets") {
    Copy-Item -Recurse -Force "$sourceDir\assets" "$targetDir\"
}
if (Test-Path "$sourceDir\rules") {
    Copy-Item -Recurse -Force "$sourceDir\rules" "$targetDir\"
}
if (Test-Path "$sourceDir\skills") {
    Copy-Item -Recurse -Force "$sourceDir\skills" "$targetDir\"
}

Write-Host "Berhasil menyinkronkan plugin aurora-team!" -ForegroundColor Green
Write-Host "Folder plugin aktif di: $targetDir" -ForegroundColor DarkGray
