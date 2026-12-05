$ErrorActionPreference = 'Stop'
foreach ($name in @('ALPACA_API_KEY','ALPACA_API_SECRET')) {
    $value = [Environment]::GetEnvironmentVariable($name,'User')
    if ([string]::IsNullOrWhiteSpace($value)) { throw "Missing user environment variable: $name" }
    [Environment]::SetEnvironmentVariable($name,$value,'Process')
}
try {
    $version = & node --version
    if ($version -notmatch '^v24\.') { throw 'Node.js 24 LTS is required.' }
    $cache = Join-Path $env:USERPROFILE 'radar-research-cache'
    & node (Join-Path $PSScriptRoot 'research-sip-broad-develop.mjs') --build-cache $cache
    if ($LASTEXITCODE -ne 0) { throw "Downloader exited with code $LASTEXITCODE" }
} finally {
    foreach ($name in @('ALPACA_API_KEY','ALPACA_API_SECRET')) { [Environment]::SetEnvironmentVariable($name,$null,'Process') }
}
