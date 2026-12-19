$ErrorActionPreference='Stop'
if ($env:OS -ne 'Windows_NT') { throw 'Use a server secret manager on non-Windows systems.' }
$directory = Join-Path $env:LOCALAPPDATA 'Testum'
$destination = Join-Path $directory 'telegram.dpapi'
$secret = Read-Host 'Telegram bot token (hidden)' -AsSecureString
try {
    if ($secret.Length -lt 35 -or $secret.Length -gt 100) { throw 'Invalid key length' }
    [void][IO.Directory]::CreateDirectory($directory)
    $secret | ConvertFrom-SecureString | Set-Content -LiteralPath $destination -Encoding ASCII
    $local = Join-Path $PSScriptRoot '..\.local'
    [void][IO.Directory]::CreateDirectory($local)
    Set-Content -LiteralPath (Join-Path $local 'telegram.enabled') -Value '1' -Encoding ASCII
    Write-Output 'Protected with Windows DPAPI for this Windows account. Restart the server.'
} finally {
    $secret.Dispose()
}
