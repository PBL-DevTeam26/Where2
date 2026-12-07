[CmdletBinding()]
param(
    [string]$ApiUrl,
    [string]$LanIp
)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$apiDirectory = Join-Path $root 'services/api'
$mobileDirectory = Join-Path $root 'apps/mobile'

function Invoke-Checked {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program $($Arguments -join ' ') failed with exit code $LASTEXITCODE." }
}

function Initialize-EnvFile {
    param([string]$Directory)
    $path = Join-Path $Directory '.env'
    if (!(Test-Path -LiteralPath $path)) {
        Copy-Item -LiteralPath (Join-Path $Directory '.env.example') -Destination $path
    }
    return $path
}

function Set-EnvFileValues {
    param([string]$Path, [System.Collections.IDictionary]$Values)
    $keys = ($Values.Keys | ForEach-Object { [regex]::Escape($_) }) -join '|'
    $lines = @(Get-Content -LiteralPath $Path -Encoding UTF8 |
        Where-Object { $_ -notmatch "^\s*(?:export\s+)?(?:$keys)\s*=" })
    foreach ($key in $Values.Keys) { $lines += "$key=$($Values[$key])" }
    [IO.File]::WriteAllLines($Path, [string[]]$lines, [Text.UTF8Encoding]::new($false))
}

function Get-ApiHealth {
    param([string]$BaseUrl)
    try { return (Invoke-RestMethod -Uri "$BaseUrl/health" -UseBasicParsing -TimeoutSec 2).status -eq 'ok' }
    catch { return $false }
}

$apiProcess = $null
Push-Location $root
try {
    if ($ApiUrl) {
        if ($LanIp) { throw 'Use -ApiUrl for a shared API or -LanIp for a local API.' }
        $uri = $null
        if (![uri]::TryCreate($ApiUrl, [UriKind]::Absolute, [ref]$uri) -or
            $uri.Scheme -notin @('http','https') -or !$uri.Host -or $uri.IsLoopback -or
            $uri.AbsolutePath -ne '/' -or $uri.Query -or $uri.Fragment -or $uri.UserInfo) {
            throw 'Use the shared API origin, e.g. -ApiUrl http://192.168.1.93:3101.'
        }
        $ApiUrl = $uri.GetLeftPart([UriPartial]::Authority)
        if (!(Get-ApiHealth $ApiUrl)) { throw "Cannot reach $ApiUrl/health. Start the shared API first." }
    } else {
        if (!$LanIp) {
            $network = Get-NetIPConfiguration | Where-Object {
                $_.NetAdapter.HardwareInterface -and $_.IPv4DefaultGateway -and $_.IPv4Address
            } | Sort-Object { $_.NetIPv4Interface.InterfaceMetric } | Select-Object -First 1
            $LanIp = $network.IPv4Address.IPAddress | Select-Object -First 1
        }
        $address = $null
        if (![ipaddress]::TryParse($LanIp, [ref]$address) -or
            $address.AddressFamily -ne [System.Net.Sockets.AddressFamily]::InterNetwork -or
            [ipaddress]::IsLoopback($address)) {
            throw 'No LAN IPv4 found. Run ipconfig and supply -LanIp with the Wi-Fi IPv4 address.'
        }
        $apiEnv = Initialize-EnvFile $apiDirectory
        foreach ($key in @('DATABASE_URL','PORT')) {
            [Environment]::SetEnvironmentVariable($key, $null, 'Process')
            if (!(Select-String -LiteralPath $apiEnv -Pattern "^\s*$key\s*=\s*\S" -Quiet)) {
                $default = (Select-String -LiteralPath (Join-Path $apiDirectory '.env.example') -Pattern "^$key=").Line
                Add-Content -LiteralPath $apiEnv -Value $default -Encoding UTF8
            }
        }
        Push-Location $apiDirectory
        try {
            $port = & node.exe --env-file=.env -e "const url = new URL(process.env.DATABASE_URL); if (!['localhost', '127.0.0.1'].includes(url.hostname)) throw Error('Local startup requires a local DATABASE_URL'); const port = Number(process.env.PORT); if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Invalid API PORT'); console.log(port)"
            if ($LASTEXITCODE -ne 0) { throw 'Check DATABASE_URL and PORT in services/api/.env.' }
        } finally { Pop-Location }
        if (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue) {
            throw "Port $port is already in use. Stop that API or reuse it with -ApiUrl."
        }
        Set-EnvFileValues $apiEnv ([ordered]@{ MVP_CATALOG_ENABLED = '1'; MVP_PILOT_OPEN = '1' })
        $env:MVP_CATALOG_ENABLED = '1'
        $env:MVP_PILOT_OPEN = '1'
        Invoke-Checked 'docker.exe' @('compose','-p','explorexp-m1','up','-d','--wait','db')
        Push-Location $apiDirectory
        try {
            Invoke-Checked 'npm.cmd' @('ci')
            Invoke-Checked 'npm.cmd' @('run','db:migrate')
            Invoke-Checked 'npm.cmd' @('run','mvp-pilot:prepare:v2')
        } finally { Pop-Location }

        $apiLog = Join-Path ([IO.Path]::GetTempPath()) "explorexp-pilot-v2-$PID.log"
        $apiOptions = @{ FilePath = 'node.exe'; ArgumentList = 'src/server.js'; WorkingDirectory = $apiDirectory
            WindowStyle = 'Hidden'; PassThru = $true; RedirectStandardOutput = $apiLog; RedirectStandardError = "$apiLog.err" }
        $apiProcess = Start-Process @apiOptions
        $ApiUrl = 'http://{0}:{1}' -f $LanIp, $port
        $deadline = (Get-Date).AddSeconds(20)
        do {
            $ready = Get-ApiHealth "http://127.0.0.1:$port"
            if (!$ready -and !$apiProcess.HasExited) { Start-Sleep -Milliseconds 250 }
        } until ($ready -or $apiProcess.HasExited -or (Get-Date) -ge $deadline)
        if (!$ready) { throw "API did not start. See $apiLog.err." }
    }

    $mobileEnv = Initialize-EnvFile $mobileDirectory
    Set-EnvFileValues $mobileEnv ([ordered]@{ EXPO_PUBLIC_API_BASE_URL = $ApiUrl; EXPO_PUBLIC_MVP_PILOT = '1' })
    $env:EXPO_PUBLIC_API_BASE_URL = $ApiUrl
    $env:EXPO_PUBLIC_MVP_PILOT = '1'
    Write-Host "Pilot V2 API: $ApiUrl"
    Set-Location $mobileDirectory
    Invoke-Checked 'npm.cmd' @('ci')
    Invoke-Checked 'npm.cmd' @('run','start','--','--lan','--clear')
} finally {
    if ($apiProcess -and !$apiProcess.HasExited) { Stop-Process -InputObject $apiProcess -ErrorAction SilentlyContinue }
    Pop-Location
}
