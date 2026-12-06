param([switch]$SpyOnly,[switch]$SampledQuotes)
$ErrorActionPreference = 'Stop'
foreach ($name in @('ALPACA_API_KEY','ALPACA_API_SECRET')) {
    $value = [Environment]::GetEnvironmentVariable($name,'User')
    if ([string]::IsNullOrWhiteSpace($value)) { throw "Missing user environment variable: $name" }
    [Environment]::SetEnvironmentVariable($name,$value,'Process')
}
try {
    $version = & node --version
    if ($LASTEXITCODE -ne 0 -or $version -notmatch '^v(\d+)\.') { throw 'Cannot determine Node.js version.' }
    if ([int]$Matches[1] -lt 24) { throw 'Node.js 24 or newer is required.' }
    & node (Join-Path $PSScriptRoot 'research-sip-broad-develop.mjs') --self-test
    if ($LASTEXITCODE -ne 0) { throw 'Downloader self-test failed.' }
    $cache = Join-Path $env:USERPROFILE 'radar-research-cache'
    if ($SampledQuotes) {
        & node (Join-Path $PSScriptRoot 'sip-four-year-cache.mjs') --download-sampled-quotes $cache
        if ($LASTEXITCODE -ne 0) { throw "Sampled quote downloader exited with code $LASTEXITCODE" }
        return
    }
    if ($SpyOnly) {
        & node (Join-Path $PSScriptRoot 'sip-four-year-cache.mjs') --build-spy $cache
        if ($LASTEXITCODE -ne 0) { throw "SPY downloader exited with code $LASTEXITCODE" }
        return
    }
    & node (Join-Path $PSScriptRoot 'research-sip-broad-develop.mjs') --build-cache $cache
    if ($LASTEXITCODE -ne 0) { throw "Downloader exited with code $LASTEXITCODE" }
    & node (Join-Path $PSScriptRoot 'sip-four-year-cache.mjs') --rolling-universe $cache
    if ($LASTEXITCODE -ne 0) { throw "Rolling universe exited with code $LASTEXITCODE" }
} finally {
    foreach ($name in @('ALPACA_API_KEY','ALPACA_API_SECRET')) { [Environment]::SetEnvironmentVariable($name,$null,'Process') }
}
