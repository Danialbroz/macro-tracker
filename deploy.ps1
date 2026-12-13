# Publish the site to https://macro-tracker-dan.pages.dev
# Only the files listed here go online. Add any new file the site needs.
$files = 'index.html', 'backup.html', 'sw.js', 'manifest.webmanifest', 'icons/favicon.svg', 'icons/logo.png', 'icons/favicon-32.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
$out = Join-Path $env:TEMP 'macro-tracker-dan-site'
if (Test-Path $out) { Remove-Item -Recurse -Force $out }
New-Item -ItemType Directory (Join-Path $out 'icons') | Out-Null
foreach ($f in $files) { Copy-Item (Join-Path $PSScriptRoot $f) (Join-Path $out $f) }
Push-Location $PSScriptRoot
# the guard worker goes first: it holds the PIN lock's Guard class, which the site is bound to.
npx --yes wrangler@4 deploy -c worker/wrangler.toml
# wrangler picks up the functions folder from the current directory
npx --yes wrangler@4 pages deploy $out --project-name macro-tracker-dan --branch main
Pop-Location
