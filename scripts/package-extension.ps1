#Requires -Version 5.1
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root 'manifest.json'
$manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
$version = $manifest.version
$distDir = Join-Path $root 'dist'
$zipName = "quick-tiles-v$version.zip"
$zipPath = Join-Path $distDir $zipName

$include = @(
    'manifest.json',
    'background.js',
    'popup.html',
    'popup.js',
    'styles.css',
    'group-modal.html',
    'lib',
    'icons',
    '_locales'
)

if (Test-Path $distDir) {
    Remove-Item $distDir -Recurse -Force
}
New-Item -ItemType Directory -Path $distDir | Out-Null

$stage = Join-Path $distDir 'stage'
New-Item -ItemType Directory -Path $stage | Out-Null

foreach ($item in $include) {
    $source = Join-Path $root $item
    if (-not (Test-Path $source)) {
        throw "Missing required path: $item"
    }
    Copy-Item $source (Join-Path $stage $item) -Recurse -Force
}

# Exclude legacy non-square source icon from package
$legacyIcon = Join-Path $stage 'icons\phonebook.png'
if (Test-Path $legacyIcon) {
    Remove-Item $legacyIcon -Force
}

if (Test-Path $zipPath) {
    Remove-Item $zipPath -Force
}

Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zipPath -CompressionLevel Optimal
Remove-Item $stage -Recurse -Force

Write-Host "Created: $zipPath"
