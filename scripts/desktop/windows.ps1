param([ValidateSet('stable','develop')][string]$Channel = 'develop')
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or !$IsWindows) { throw 'Run only on a disposable Windows runner' }
$root = (New-Item -ItemType Directory -Path "$env:RUNNER_TEMP/dsh-test").FullName
$feed = "https://download.deepseek.com/dsh-desk/feeds/win-x64/$Channel.yml"
curl.exe -fsS --retry 3 --max-time 60 $feed -o "$root/feed.yml"
if ($LASTEXITCODE) { throw 'Host feed unavailable' }
$yaml = Get-Content "$root/feed.yml" -Raw
function Get-FeedValue([string]$Key) {
    if ($yaml -notmatch "(?m)^$Key\s*:\s*(?:>-?\s*)?(\S+)") { throw "Missing $Key" }
    return $Matches[1]
}
$version = Get-FeedValue version
if ($version -notmatch '^\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?$') { throw 'Malformed version' }
$url = Get-FeedValue path
if ($url -cne "https://download.deepseek.com/dsh-desk/bin/win-x64/$Channel/deepseek-harness-$version-win-x64.exe") { throw 'Unexpected installer path' }
Write-Output "Official Windows x64 $Channel $version"
$installer = "$root/desktop.exe"
curl.exe --fail --silent --show-error --retry 2 --max-time 180 $url -o $installer
if ($LASTEXITCODE) { throw 'Download failed' }
$expected = [Convert]::ToHexString([Convert]::FromBase64String((Get-FeedValue sha512)))
if ((Get-FileHash $installer -Algorithm SHA512).Hash -ne $expected) { throw 'Installer digest mismatch' }
function Test-DeepSeekSignature([string]$File) {
    $signature = Get-AuthenticodeSignature -LiteralPath $File
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.GetNameInfo('SimpleName',$false) -ne 'Hangzhou DeepSeek Artificial Intelligence Co., Ltd.') {
        throw "Unexpected desktop signature ($($signature.Status))"
    }
}
Test-DeepSeekSignature $installer
7z e $installer 'app-64.7z' -r "-o$root" -y -bso0
if ($LASTEXITCODE) { throw 'NSIS extraction failed' }
7z x "$root/app-64.7z" "-o$root/app" -y -bso0
if ($LASTEXITCODE) { throw 'Application extraction failed' }
$exe = Join-Path $root 'app/DeepSeek Harness.exe'
Test-DeepSeekSignature $exe
New-Item -ItemType Directory evidence | Out-Null
@{ channel=$Channel; hostVersion=$version; feed=$feed; installerSha512=$expected; exeSha256=(Get-FileHash $exe).Hash; asarSha256=(Get-FileHash "$root/app/resources/app.asar").Hash; source=$env:GITHUB_SHA } | ConvertTo-Json | Set-Content evidence/host.json
"DSH_EXE=$exe" | Add-Content $env:GITHUB_ENV
"DSH_ROOT=$root" | Add-Content $env:GITHUB_ENV
Write-Output "Verified executable and installer signatures"
