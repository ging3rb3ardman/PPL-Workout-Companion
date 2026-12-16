# Bundles template.html + app.css + assets + vendor/material-web.js + plan.config.js + research.config.js + engine.js + tread.js + coach.js + tv.js + screen.js + app.js into one
# self-contained HTML file at the project root. No Node or other tools needed.
# Also writes test-runner.html (git-ignored): open it in a browser to run test.js without Node.
# Usage (from anywhere):  powershell -ExecutionPolicy Bypass -File "HTML Utility Files\build.ps1"
$ErrorActionPreference = 'Stop'
$src = $PSScriptRoot
$out = Join-Path (Split-Path $src -Parent) 'ppl-workout-companion.html'
$utf8 = New-Object System.Text.UTF8Encoding $false
function Read-Src($name) { [IO.File]::ReadAllText((Join-Path $src $name), $utf8).TrimEnd() }

$html = Read-Src 'template.html'

# Fonts (Google Fonts, latin subset, SIL OFL 1.1) inlined as data URIs.
$latin = 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD'
$fonts = @(
  @('IBM Plex Mono', 500, 'plex-mono-500.woff2'),
  @('IBM Plex Mono', 700, 'plex-mono-700.woff2'), @('Share Tech Mono', 400, 'share-tech-mono.woff2'))
$fontCss = ($fonts | ForEach-Object {
  $b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $src "assets\fonts\$($_[2])")))
  "@font-face { font-family: '$($_[0])'; font-style: normal; font-weight: $($_[1]); font-display: swap; " +
  "src: url(data:font/woff2;base64,$b64) format('woff2'); unicode-range: $latin; }"
}) -join "`n"
$html = $html.Replace('/*@@fonts@@*/', $fontCss)

# Icons: assets/icons/*.svg -> const ICONS = { name: pathData | [pathData, viewBox] }.
$entries = foreach ($f in Get-ChildItem (Join-Path $src 'assets\icons') -Filter *.svg | Sort-Object Name) {
    $svg = [IO.File]::ReadAllText($f.FullName, $utf8)
    $m = [regex]::Match($svg, '<path d="([^"]+)"')
    if (-not $m.Success) { throw "No path in $($f.Name)" }
    $vb = [regex]::Match($svg, 'viewBox="([^"]+)"')
    $vb = if ($vb.Success) { $vb.Groups[1].Value } else { '0 0 24 24' }
    if ($vb -eq '0 -960 960 960') { "  '$($f.BaseName)': '$($m.Groups[1].Value)'" }
    else { "  '$($f.BaseName)': ['$($m.Groups[1].Value)', '$vb']" }
}
$html = $html.Replace('/*@@icons@@*/', "const ICONS = {`n$($entries -join ",`n")`n};")

foreach ($name in 'app.css', 'vendor/material-web.js', 'plan.config.js', 'research.config.js', 'engine.js', 'tread.js', 'coach.js', 'tv.js', 'screen.js', 'app.js') {
    $marker = "/*@@$name@@*/"
    $text = Read-Src $name
    if (-not $html.Contains($marker)) { throw "Marker $marker missing from template.html" }
    if ($text.Contains('</script')) { throw "$name contains '</script'; cannot inline" }
    $html = $html.Replace($marker, $text)
}
[IO.File]::WriteAllText($out, $html, $utf8)
Write-Output "Built $out"

# Test runner: shims CommonJS and Node's assert so test.js runs unchanged (minus the plan-vs-note check, which reads a file).
$runner = @'
<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Engine tests</title>
<style>body{font:14px/1.5 ui-monospace,Consolas,monospace;padding:16px}</style></head>
<body><h1>test.js</h1><pre id="r">running...</pre>
<script>var module = { exports: {} }; window.onerror = m => { document.getElementById('r').textContent = 'FAIL ' + m; };</script>
<script>
/*@@plan.config.js@@*/
</script>
<script>var __plan = module.exports; module = { exports: {} };</script>
<script>
/*@@engine.js@@*/
</script>
<script>
(function (console, require) {
/*@@test.js@@*/
})({ log: s => { document.getElementById('r').textContent = s; } },
   n => ({ assert: { strictEqual(a, b, m) { if (a !== b) throw new Error(m || (a + ' !== ' + b)); } }, './plan.config.js': __plan, './engine.js': module.exports }[n]));
</script>
</body></html>
'@
foreach ($name in 'plan.config.js', 'engine.js', 'test.js') { $runner = $runner.Replace("/*@@$name@@*/", (Read-Src $name)) }
$runnerOut = Join-Path $src 'test-runner.html'
[IO.File]::WriteAllText($runnerOut, $runner, $utf8)
Write-Output "Built $runnerOut"
