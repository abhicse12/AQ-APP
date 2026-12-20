param(
  [Parameter(Mandatory=$true)][ValidatePattern('^[a-z0-9]+$')][string]$AppId,
  [ValidatePattern('^[A-Za-z0-9-]+$')][string]$Branch = 'main'
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$region = 'ap-south-1'
Set-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
node --env-file=.env scripts/check-dist.mjs
if ($LASTEXITCODE -ne 0) {throw 'Build inspection failed'}
$branchInfo = aws amplify get-branch --app-id $AppId --branch-name $Branch --region $region --output json --no-cli-pager | ConvertFrom-Json
if (!$branchInfo.branch.branchArn) { throw 'Target hosting branch unavailable' }

Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = (Resolve-Path -LiteralPath dist).Path
New-Item -ItemType Directory -Force -Path .tmp | Out-Null
$zipPath = Join-Path $PWD ('.tmp/site-' + [System.Guid]::NewGuid().ToString('N') + '.zip')
$archive = [System.IO.Compression.ZipFile]::Open($zipPath, 'Create')
try {
  foreach ($file in Get-ChildItem -LiteralPath $root -File -Recurse) {
    $entry = $file.FullName.Substring($root.Length + 1).Replace('\','/')
    [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $entry) | Out-Null
  }
} finally { $archive.Dispose() }

$upload = aws amplify create-deployment --app-id $AppId --branch-name $Branch --region $region --output json --no-cli-pager | ConvertFrom-Json
if (!$upload.jobId -or !$upload.zipUploadUrl) { throw 'Unable to initialize deployment' }
try {
  Invoke-WebRequest -UseBasicParsing -Uri $upload.zipUploadUrl -Method Put -InFile $zipPath -ContentType 'application/zip' | Out-Null
} catch { throw 'Unable to upload the static archive to Amplify' }
aws amplify start-deployment --app-id $AppId --branch-name $Branch --job-id $upload.jobId --region $region --query "jobSummary.[jobId,status]" --output text --no-cli-pager
if ($LASTEXITCODE -ne 0) {throw 'Unable to start the hosting release'}
do {
  Start-Sleep -Seconds 6
  $status = aws amplify get-job --app-id $AppId --branch-name $Branch --job-id $upload.jobId --region $region --query "job.summary.status" --output text --no-cli-pager
  if ($LASTEXITCODE -ne 0) {throw 'Unable to check release status'}
} while ($status -in 'CREATED','PENDING','PROVISIONING','RUNNING','CANCELLING')
if ($status -ne 'SUCCEED') {throw "Amplify release status $status"}
Write-Output "Published https://$Branch.$AppId.amplifyapp.com"
