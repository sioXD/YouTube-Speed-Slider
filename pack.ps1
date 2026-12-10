#!/usr/bin/env pwsh

# Clean previous build artifacts
if (Test-Path web-ext-artifacts) {
	Remove-Item web-ext-artifacts -Recurse -Force
}

$tempChromeDir = $null

try {
	# Read version from manifest.json
	$manifest = Get-Content manifest.json -Raw | ConvertFrom-Json
	$version = $manifest.version
	$currentDate = Get-Date -Format "dd.MM.yy"

	# Stamp version and date into popup.html
	$popupPath = (Resolve-Path "src/popup/popup.html").Path
	$utf8NoBom = [System.Text.UTF8Encoding]::new($false)
	$popupContent = [System.IO.File]::ReadAllText($popupPath, $utf8NoBom)
	$popupContent = $popupContent -replace '(<div id="version"[^>]*>)[\s\S]*?(</div>)', "`$1v$version - upgraded on $currentDate`$2"
	[System.IO.File]::WriteAllText($popupPath, $popupContent, $utf8NoBom)

	$ignoreFiles = @(
		"docs",
		"fuer_chrome",
		"META-INF",
		"AGENTS.md",
		"CHANGELOG.md",
		"CONTRIBUTING.md",
		"LICENSE",
		"original_README.md",
		"pack.ps1",
		"pack.sh",
		"README.md",
		"SECURITY.md",
		"TODO.md"
	)

	$firefoxZipName = "youtube_speed_slider-$version-firefox.zip"
	$chromeZipName = "youtube_speed_slider-$version-chrome.zip"

	# Build Firefox package with web-ext
	if (-not (Get-Command web-ext -ErrorAction SilentlyContinue)) {
		Write-Host "web-ext not found" -ForegroundColor Red
		Write-Host "Install it with: " -NoNewline
		Write-Host "npm install --global web-ext" -ForegroundColor Blue
		throw "canceled"
	}

	& web-ext build --filename $firefoxZipName --ignore-files @ignoreFiles
	if ($LASTEXITCODE -ne 0) {
		throw "web-ext build (Firefox) failed"
	}

	$firefoxArchive = Join-Path "web-ext-artifacts" $firefoxZipName
	if (-not (Test-Path $firefoxArchive)) {
		throw "web-ext did not produce Firefox build artifact"
	}

	# Build Chrome package (without browser_specific_settings)
	Add-Type -AssemblyName System.IO.Compression.FileSystem
	$tempChromeDir = Join-Path ([System.IO.Path]::GetTempPath()) ("yt-speed-slider-chrome-" + [guid]::NewGuid().ToString("N"))
	[System.IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path $firefoxArchive), $tempChromeDir)

	$chromeManifestPath = Join-Path $tempChromeDir "manifest.json"
	$chromeManifest = Get-Content $chromeManifestPath -Raw | ConvertFrom-Json
	$chromeManifest.PSObject.Properties.Remove("browser_specific_settings")
	$chromeManifestJson = $chromeManifest | ConvertTo-Json -Depth 10
	[System.IO.File]::WriteAllText($chromeManifestPath, $chromeManifestJson, [System.Text.UTF8Encoding]::new($false))

	& web-ext build --source-dir $tempChromeDir --artifacts-dir web-ext-artifacts --filename $chromeZipName
	if ($LASTEXITCODE -ne 0) {
		throw "web-ext build (Chrome) failed"
	}

	$chromeArchive = Join-Path "web-ext-artifacts" $chromeZipName
	if (-not (Test-Path $chromeArchive)) {
		throw "web-ext did not produce Chrome build artifact"
	}

	Write-Host "Packages created successfully with Version $version ($currentDate):" -ForegroundColor Green
	Write-Host "  - $firefoxArchive" -ForegroundColor Green
	Write-Host "  - $chromeArchive" -ForegroundColor Green
	exit 0
}
catch {
	Write-Host "Error: $_" -ForegroundColor Red
	if ($Host.UI.RawUI.WindowTitle) { Read-Host "Press Enter to exit" }
	exit 1
}
finally {
	if ($tempChromeDir -and (Test-Path $tempChromeDir)) {
		Remove-Item $tempChromeDir -Recurse -Force
	}
}
