<#
.SYNOPSIS
  One-time Azure setup for TTMM: PostgreSQL + a Container App running the ghcr.io image,
  plus a passwordless (OpenID Connect) sign-in for the GitHub deploy workflow.

.DESCRIPTION
  Run it once, after:
    1. Azure for Students is active and you have run `az login`.
    2. The GitHub workflow has pushed at least one image (ghcr.io/<owner>/ttmm:latest),
       and that package is public - or you pass -GhcrToken (a GitHub token with read:packages).

  It creates, in one resource group:
    - Azure Database for PostgreSQL flexible server (Burstable B1ms, 32 GB) with a "ttmm" database
    - A Container Apps environment and the "ttmm" app (0.25 vCPU, 0.5 GiB, always 1 replica)
    - An app registration that lets GitHub Actions deploy to this resource group only

  Secrets (database password, JWT secret) are generated here and stored only as Container App
  secrets. They are never printed or written to disk.

.EXAMPLE
  ./deploy/azure/setup.ps1 -GitHubRepo kaustubh/ttmm -GoogleClientId 1234-abc.apps.googleusercontent.com
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)] [string] $GitHubRepo,          # owner/name, e.g. kaustubh/ttmm
  [Parameter(Mandatory)] [string] $GoogleClientId,
  [string] $Location = 'indonesiacentral',          # Azure for Students allows only a few regions; this is the closest to India with Container Apps + PostgreSQL
  [string] $ResourceGroup = 'ttmm-rg',
  [string] $Name = 'ttmm',
  [string] $Domain = '',                                 # e.g. ttmmapp.tech (set later is fine)
  [string] $GhcrToken = ''                               # only if the ghcr.io package is private
)

$ErrorActionPreference = 'Stop'

function Invoke-Az {
  # Runs az, fails loudly on a non-zero exit code, returns trimmed output.
  $out = & az @args
  if ($LASTEXITCODE -ne 0) { throw "az $($args[0..2] -join ' ') ... failed (exit $LASTEXITCODE)" }
  if ($out) { return ($out -join "`n").Trim() }
}

function Get-AzQuiet {
  # For 'does it exist?' checks: returns output or nothing, never throws. (In Windows PowerShell 5.1,
  # redirecting a native command's stderr while ErrorActionPreference is Stop would throw.)
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    $out = & az @args 2>$null
    if ($LASTEXITCODE -eq 0 -and $out) { return ($out -join "`n").Trim() }
  } finally {
    $ErrorActionPreference = $prev
  }
}

function New-Secret([int] $length) {
  # Letters and digits only, so it is safe inside a connection URL.
  $chars = [char[]]'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
  $bytes = New-Object byte[] $length
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })
}

if ($GitHubRepo -notmatch '^[\w.-]+/[\w.-]+$') { throw 'GitHubRepo must look like owner/name' }
$owner = $GitHubRepo.Split('/')[0].ToLower()
$image = "ghcr.io/$owner/ttmm:latest"

Write-Host '== Checking your Azure sign-in'
$subscription = Invoke-Az account show --query id -o tsv
$tenant = Invoke-Az account show --query tenantId -o tsv
Write-Host "   Subscription $subscription"

if ((Invoke-Az group exists -n $ResourceGroup) -eq 'true') {
  $existing = Get-AzQuiet containerapp show -n $Name -g $ResourceGroup --query name -o tsv
  if ($existing) {
    throw "The app '$Name' already exists in '$ResourceGroup'. To change it, use 'az containerapp update' (see docs/deploy-azure.md)."
  }
}

Write-Host '== Preparing Azure (extensions and resource providers; first time takes a few minutes)'
Invoke-Az extension add --name containerapp --upgrade --yes --only-show-errors | Out-Null
foreach ($ns in 'Microsoft.App', 'Microsoft.OperationalInsights', 'Microsoft.DBforPostgreSQL') {
  Invoke-Az provider register --namespace $ns --wait | Out-Null
}

Write-Host "== Resource group $ResourceGroup in $Location"
Invoke-Az group create -n $ResourceGroup -l $Location --only-show-errors | Out-Null

# Server names are global, so add a short suffix that stays the same for this subscription.
$suffix = $subscription.Replace('-', '').Substring(0, 6)
$pgServer = "$Name-db-$suffix"
$pgUser = 'ttmmadmin'
$pgPassword = New-Secret 32

$pgExists = Get-AzQuiet postgres flexible-server show -g $ResourceGroup -n $pgServer --query name -o tsv
if ($pgExists) {
  Write-Host "== PostgreSQL $pgServer already exists (an earlier run stopped part-way); setting a new password"
  Invoke-Az postgres flexible-server update -g $ResourceGroup -n $pgServer --admin-password $pgPassword --only-show-errors | Out-Null
} else {
  Write-Host "== PostgreSQL $pgServer (Burstable B1ms, 32 GB) - this takes 5-10 minutes"
  # --public-access 0.0.0.0 lets services inside Azure (the Container App) connect; the internet can't.
  Invoke-Az postgres flexible-server create `
    -g $ResourceGroup -n $pgServer -l $Location `
    --tier Burstable --sku-name Standard_B1ms --storage-size 32 --version 16 `
    --admin-user $pgUser --admin-password $pgPassword `
    --public-access 0.0.0.0 `
    --yes --only-show-errors | Out-Null
}
# The database is created on its own: newer az versions only accept --database-name on create for elastic clusters.
$dbExists = Get-AzQuiet postgres flexible-server db show -g $ResourceGroup -s $pgServer -n ttmm --query name -o tsv
if (-not $dbExists) {
  Write-Host '== Database ttmm'
  Invoke-Az postgres flexible-server db create -g $ResourceGroup -s $pgServer -n ttmm --only-show-errors | Out-Null
}
$pgHost = Invoke-Az postgres flexible-server show -g $ResourceGroup -n $pgServer --query fullyQualifiedDomainName -o tsv
$databaseUrl = "postgres://${pgUser}:${pgPassword}@${pgHost}:5432/ttmm?sslmode=require"

Write-Host "== Container Apps environment $Name-env"
$envExists = Get-AzQuiet containerapp env show -n "$Name-env" -g $ResourceGroup --query name -o tsv
if (-not $envExists) {
  # WorkloadProfiles (with only the pay-per-use Consumption profile): newer az versions otherwise make an
  # "Express" environment, which can't have a custom domain.
  Invoke-Az containerapp env create -n "$Name-env" -g $ResourceGroup -l $Location --environment-mode WorkloadProfiles --only-show-errors | Out-Null
}

Write-Host "== Container App $Name from $image"
$jwtSecret = New-Secret 64
$createArgs = @(
  'containerapp', 'create', '-n', $Name, '-g', $ResourceGroup, '--environment', "$Name-env",
  '--image', $image, '--target-port', '8787', '--ingress', 'external',
  '--cpu', '0.25', '--memory', '0.5Gi',
  # One replica, always on: live updates and rate limits are kept in memory (see README).
  '--min-replicas', '1', '--max-replicas', '1',
  '--secrets', "database-url=$databaseUrl", "jwt-secret=$jwtSecret",
  '--env-vars', 'DATABASE_URL=secretref:database-url', 'JWT_SECRET=secretref:jwt-secret',
  "GOOGLE_CLIENT_ID=$GoogleClientId", 'TRUST_PROXY_HOPS=1', 'APP_ORIGIN=https://localhost',
  '--only-show-errors'
)
if ($GhcrToken) {
  $createArgs += @('--registry-server', 'ghcr.io', '--registry-username', $owner, '--registry-password', $GhcrToken)
}
Invoke-Az @createArgs | Out-Null

$fqdn = Invoke-Az containerapp show -n $Name -g $ResourceGroup --query properties.configuration.ingress.fqdn -o tsv
$origin = if ($Domain) { "https://$Domain" } else { "https://$fqdn" }
Invoke-Az containerapp update -n $Name -g $ResourceGroup --set-env-vars "APP_ORIGIN=$origin" --only-show-errors | Out-Null

Write-Host '== GitHub Actions sign-in (OpenID Connect, no stored password)'
$appId = Get-AzQuiet ad app list --display-name "$Name-github-deploy" --query '[0].appId' -o tsv
if (-not $appId) {
  $appId = Invoke-Az ad app create --display-name "$Name-github-deploy" --query appId -o tsv
  Invoke-Az ad sp create --id $appId --only-show-errors | Out-Null
}
$rgScope = "/subscriptions/$subscription/resourceGroups/$ResourceGroup"
# Contributor on this resource group only: enough to update the app, nothing else in your account.
$assigned = Get-AzQuiet role assignment create --assignee $appId --role Contributor --scope $rgScope --query id -o tsv
if (-not $assigned) {
  Start-Sleep -Seconds 20 # a brand-new app registration can take a moment to appear
  Invoke-Az role assignment create --assignee $appId --role Contributor --scope $rgScope --only-show-errors | Out-Null
}
$credFile = Join-Path ([IO.Path]::GetTempPath()) 'ttmm-federated-credential.json'
@{
  name      = 'github-production'
  issuer    = 'https://token.actions.githubusercontent.com'
  # The workflow's deploy job runs in the "production" environment.
  subject   = "repo:${GitHubRepo}:environment:production"
  audiences = @('api://AzureADTokenExchange')
} | ConvertTo-Json | Set-Content -Path $credFile -Encoding ascii
$hasCred = Get-AzQuiet ad app federated-credential list --id $appId --query "[?name=='github-production'].name" -o tsv
if (-not $hasCred) {
  Invoke-Az ad app federated-credential create --id $appId --parameters "@$credFile" --only-show-errors | Out-Null
}
Remove-Item $credFile -ErrorAction SilentlyContinue

Write-Host '== Checking the app'
$healthy = $false
foreach ($i in 1..30) {
  try {
    $r = Invoke-RestMethod -Uri "https://$fqdn/healthz" -TimeoutSec 10
    if ($r.ok) { $healthy = $true; break }
  } catch { Start-Sleep -Seconds 10 }
}

Write-Host ''
Write-Host '================ Done ================'
Write-Host "App:            https://$fqdn  (health: $(if ($healthy) { 'OK' } else { 'not yet - see docs/deploy-azure.md' }))"
Write-Host "APP_ORIGIN:     $origin"
Write-Host ''
Write-Host 'Next steps:'
Write-Host "1. Google Cloud Console > your OAuth client > Authorised JavaScript origins: add $origin"
Write-Host "2. GitHub > $GitHubRepo > Settings > Secrets and variables > Actions > Variables, add:"
Write-Host "     AZURE_CLIENT_ID        $appId"
Write-Host "     AZURE_TENANT_ID        $tenant"
Write-Host "     AZURE_SUBSCRIPTION_ID  $subscription"
Write-Host "     AZURE_RESOURCE_GROUP   $ResourceGroup"
Write-Host "     AZURE_CONTAINERAPP     $Name"
Write-Host '   From then on, every push to main deploys automatically.'
if (-not $Domain) { Write-Host '3. Custom domain (ttmmapp.tech): see docs/deploy-azure.md' }
