# MarketingAgent installer for Windows (PowerShell 5.1 or newer).
#
#   irm https://raw.githubusercontent.com/avivgerz-hue/MarketingAgent/main/scripts/install.ps1 | iex
#
# Clones the repository to %USERPROFILE%\.marketingagent, installs and builds it, adds a
# `marketingagent` command to %USERPROFILE%\.marketingagent\bin (and your user PATH), and installs the
# skill for your coding agents. Variables: MARKETINGAGENT_HOME, MARKETINGAGENT_REPO, MARKETINGAGENT_REF, MARKETINGAGENT_AGENT.
$ErrorActionPreference = "Stop"

$Home_ = if ($env:MARKETINGAGENT_HOME) { $env:MARKETINGAGENT_HOME } else { Join-Path $env:USERPROFILE ".marketingagent" }
$Repo = if ($env:MARKETINGAGENT_REPO) { $env:MARKETINGAGENT_REPO } else { "https://github.com/avivgerz-hue/MarketingAgent.git" }
$Ref = if ($env:MARKETINGAGENT_REF) { $env:MARKETINGAGENT_REF } else { "main" }
$Agent = if ($env:MARKETINGAGENT_AGENT) { $env:MARKETINGAGENT_AGENT } else { "all" }

function Need($name, $hint) {
  if (-not (Get-Command $name -ErrorAction SilentlyContinue)) { throw "$name is required. $hint" }
}
Need git "Install it with: winget install Git.Git"
Need node "Install it with: winget install OpenJS.NodeJS.LTS"
$major = [int](node -p "process.versions.node.split('.')[0]")
if ($major -lt 22) { throw "Node 22 or newer is required (found $(node -v))." }
if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
  Need corepack "Install pnpm 10: npm install -g pnpm@10.28.0"
  corepack enable 2>$null
  corepack prepare pnpm@10.28.0 --activate
}

if (Test-Path (Join-Path $Home_ ".git")) {
  Write-Host "Updating $Home_"
  git -C $Home_ fetch --quiet origin $Ref
  git -C $Home_ checkout --quiet FETCH_HEAD
} else {
  Write-Host "Cloning into $Home_"
  git clone --quiet --filter=blob:none $Repo $Home_
  git -C $Home_ checkout --quiet $Ref
}

Push-Location $Home_
try {
  pnpm install --frozen-lockfile
  if ($LASTEXITCODE -ne 0) { throw "pnpm install failed" }
  pnpm build
  if ($LASTEXITCODE -ne 0) { throw "pnpm build failed" }
} finally { Pop-Location }

$bin = Join-Path $Home_ "bin"
New-Item -ItemType Directory -Force -Path $bin | Out-Null
$cli = Join-Path $Home_ "packages\cli\bin\marketingagent.mjs"
Set-Content -Path (Join-Path $bin "marketingagent.cmd") -Value "@echo off`r`nnode `"$cli`" %*" -Encoding Ascii
$userPath = [Environment]::GetEnvironmentVariable("Path", "User")
if (($userPath -split ";") -notcontains $bin) {
  [Environment]::SetEnvironmentVariable("Path", "$userPath;$bin", "User")
  Write-Host "Added $bin to your PATH. Open a new terminal to use it."
}
$env:Path = "$env:Path;$bin"

& (Join-Path $bin "marketingagent.cmd") install-skill --agent $Agent --scope user
& (Join-Path $bin "marketingagent.cmd") doctor
if ($LASTEXITCODE -ne 0) { Write-Host "Run: marketingagent doctor --fix" }
