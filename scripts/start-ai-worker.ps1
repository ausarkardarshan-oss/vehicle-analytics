<#
.SYNOPSIS
    Starts the host-side Python AI Worker HTTP service (port 8001).
#>
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Write-Host "Starting Vehicle Analytics Python AI Worker on http://localhost:8001 ..." -ForegroundColor Cyan
python .\ai-engine\cpu-pipeline\worker_server.py
