# Builds dist/alltokens-copilot-provider-<version>.vsix.
# Usage: powershell -ExecutionPolicy Bypass -File build.ps1
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

$root = $PSScriptRoot
$version = (Get-Content (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$out = Join-Path $dist "alltokens-copilot-provider-$version.vsix"

if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }

$entries = [ordered]@{
	'[Content_Types].xml'          = Join-Path $root '[Content_Types].xml'
	'extension.vsixmanifest'       = Join-Path $root 'extension.vsixmanifest'
	'extension/package.json'       = Join-Path $root 'package.json'
	'extension/out/extension.js'   = Join-Path $root 'out/extension.js'
	'extension/README.md'          = Join-Path $root 'README.md'
	'extension/CHANGELOG.md'       = Join-Path $root 'CHANGELOG.md'
	'extension/LICENSE'            = Join-Path $root 'LICENSE'
	'extension/resources/icon.png' = Join-Path $root 'resources/icon.png'
}
Get-ChildItem (Join-Path $root 'resources/walkthrough') -File -Filter *.md | ForEach-Object {
	$entries["extension/resources/walkthrough/$($_.Name)"] = $_.FullName
}
Get-ChildItem $root -File -Filter 'package.nls*.json' | ForEach-Object {
	$entries["extension/$($_.Name)"] = $_.FullName
}

$zip = [System.IO.Compression.ZipFile]::Open($out, 'Create')
try {
	foreach ($name in $entries.Keys) {
		if (-not [System.IO.File]::Exists($entries[$name])) {
			throw "Missing file for vsix entry '$name': $($entries[$name])"
		}
		[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $entries[$name], $name) | Out-Null
	}
}
finally {
	$zip.Dispose()
}

"Built $out ($((Get-Item -LiteralPath $out).Length) bytes)"
