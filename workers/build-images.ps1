$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$stages = @('playwright','k6','zap','newman','artillery','lighthouse','trivy','semgrep')

foreach ($stage in $stages) {
  Write-Host "Building qube-$stage-worker:latest"
  docker build -t "qube-$stage-worker:latest" (Join-Path $root $stage)
}

Write-Host "All worker images built successfully."
