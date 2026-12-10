#!/usr/bin/env bash
set -euo pipefail

# Clean previous build artifacts
rm -rf web-ext-artifacts

# Read version from manifest.json
version=$(node -p "require('./manifest.json').version")
current_date=$(date +"%d.%m.%y")

# Stamp version and date into popup.html
popup="src/popup/popup.html"
sed -i "s|\(<div id=\"version\"[^>]*>\).*\(</div>\)|\1v$version - upgraded on $current_date\2|" "$popup"

# Check web-ext
if ! command -v web-ext &>/dev/null; then
	echo "web-ext not found"
	echo "Install it with: npm install --global web-ext"
	exit 1
fi

ignore_files=(
	docs
	fuer_chrome
	META-INF
	AGENTS.md
	CHANGELOG.md
	CONTRIBUTING.md
	LICENSE
	original_README.md
	pack.ps1
	pack.sh
	README.md
	SECURITY.md
	TODO.md
)

firefox_zip="youtube_speed_slider-${version}-firefox.zip"
chrome_zip="youtube_speed_slider-${version}-chrome.zip"

# Build Firefox package
web-ext build --filename "$firefox_zip" --ignore-files "${ignore_files[@]}"

if [ ! -f "web-ext-artifacts/$firefox_zip" ]; then
	echo "Error: web-ext did not produce Firefox build artifact"
	exit 1
fi

# Build Chrome package (without browser_specific_settings)
tmp_dir=$(mktemp -d)
trap 'rm -rf "$tmp_dir"' EXIT

unzip -q "web-ext-artifacts/$firefox_zip" -d "$tmp_dir"
node -e '
const fs = require("fs");
const p = process.argv[1];
const manifest = JSON.parse(fs.readFileSync(p, "utf8"));
delete manifest.browser_specific_settings;
fs.writeFileSync(p, JSON.stringify(manifest, null, "\t") + "\n", "utf8");
' "$tmp_dir/manifest.json"

web-ext build --source-dir "$tmp_dir" --artifacts-dir web-ext-artifacts --filename "$chrome_zip"

if [ ! -f "web-ext-artifacts/$chrome_zip" ]; then
	echo "Error: web-ext did not produce Chrome build artifact"
	exit 1
fi

echo "Packages created successfully with Version $version ($current_date):"
echo "  - web-ext-artifacts/$firefox_zip"
echo "  - web-ext-artifacts/$chrome_zip"
