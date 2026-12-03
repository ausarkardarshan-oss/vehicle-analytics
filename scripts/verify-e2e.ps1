<#
.SYNOPSIS
    Runs end-to-end verification across unit tests, Docker services, AI Worker,
    video upload/rejection, Run/Pause/Resume/Stop/Replay, DB persistence, snapshots, and CSV export.
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

Write-Host "=== 1. Python Unit Tests & DeepStream Guard ===" -ForegroundColor Cyan
python -m unittest discover -s ai-engine\tests -v
if ($LASTEXITCODE -ne 0) { throw "Python unit tests failed" }

python .\ai-engine\deepstream\deepstream_pipeline.py
if ($LASTEXITCODE -ne 2) { throw "Unexpected DeepStream guard exit code: $LASTEXITCODE" }
Write-Host "DeepStream guard exited cleanly (code 2)."

Write-Host "`n=== 2. Backend Unit Tests ===" -ForegroundColor Cyan
Push-Location backend
npm test
$beTestExit = $LASTEXITCODE
Pop-Location
if ($beTestExit -ne 0) { throw "Backend unit tests failed" }

Write-Host "`n=== 3. Docker Compose Health ===" -ForegroundColor Cyan
docker compose ps
$health = Invoke-RestMethod http://localhost:5000/api/health
Write-Host "Backend health: $($health | ConvertTo-Json -Compress)"
$feStatus = (Invoke-WebRequest -Uri http://localhost:5173/ -UseBasicParsing).StatusCode
Write-Host "Frontend HTTP status: $feStatus"

Write-Host "`n=== 4. Start Host Python AI Worker ===" -ForegroundColor Cyan
$workerProc = Start-Process -FilePath "python" -ArgumentList ".\ai-engine\cpu-pipeline\worker_server.py" -PassThru -WindowStyle Hidden
$ready = $false
for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 1
    try {
        $wh = Invoke-RestMethod http://127.0.0.1:8001/health
        if ($wh.status -eq "ok") {
            $ready = $true
            break
        }
    } catch {}
}
if (-not $ready) { throw "AI Worker failed to start on port 8001" }

$vid = $null
$tmpTxt = Join-Path $env:TEMP "invalid_upload_test.txt"
Set-Content -Path $tmpTxt -Value "not a video"

try {
    Write-Host "`n=== 5. Reject Invalid File Upload ===" -ForegroundColor Cyan
    $badCode = curl.exe -s -o NUL -w "%{http_code}" -F "video=@$tmpTxt;type=text/plain" http://localhost:5000/api/videos/upload
    Write-Host "Invalid upload HTTP status: $badCode"
    if ($badCode -ne "400") { throw "Expected HTTP 400 for invalid file, got $badCode" }

    Write-Host "`n=== 6. Upload Valid Sample MP4 ===" -ForegroundColor Cyan
    $up = curl.exe -s -F "video=@.\sample-media\car-detection.mp4;type=video/mp4" http://localhost:5000/api/videos/upload | ConvertFrom-Json
    $vid = $up.video.videoId
    Write-Host "Uploaded videoId=$vid ($($up.video.originalName), $($up.video.sizeBytes) bytes)"

    Write-Host "`n=== 7. Start -> Pause -> Resume -> Stop ===" -ForegroundColor Cyan
    $s1 = (Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/analysis/start -ContentType "application/json" -Body (@{ videoId = $vid; settings = @{ frameSkip = 2; confidenceThreshold = 0.35; lineYRatio = 0.60 } } | ConvertTo-Json -Depth 4)).session
    $sid1 = $s1.sessionId
    for ($i = 0; $i -lt 25; $i++) {
        Start-Sleep -Seconds 1
        $st = (Invoke-RestMethod "http://localhost:5000/api/analysis/$sid1/status").session
        if ($st.status -eq "Processing" -and $st.processedFrames -ge 6) { break }
    }
    $frameResp = Invoke-WebRequest -Uri "http://localhost:5000/api/analysis/$sid1/frame" -UseBasicParsing
    Write-Host "Live annotated frame HTTP=$($frameResp.StatusCode) bytes=$($frameResp.RawContentLength)"

    $p1 = (Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/analysis/$sid1/pause").session
    Write-Host "Paused at frame $($p1.processedFrames): status=$($p1.status)"
    $r1 = (Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/analysis/$sid1/resume").session
    Write-Host "Resumed: status=$($r1.status)"
    Start-Sleep -Seconds 1
    $x1 = (Invoke-RestMethod -Method Post -Uri "http://localhost:5000/api/analysis/$sid1/stop").session
    Write-Host "Stopped cleanly: status=$($x1.status) frames=$($x1.processedFrames)"

    Write-Host "`n=== 8. Replay Full Video to Completion ===" -ForegroundColor Cyan
    $s2 = (Invoke-RestMethod -Method Post -Uri http://localhost:5000/api/analysis/start -ContentType "application/json" -Body (@{ videoId = $vid; settings = @{ frameSkip = 3; confidenceThreshold = 0.35; lineYRatio = 0.60 } } | ConvertTo-Json -Depth 4)).session
    $sid2 = $s2.sessionId
    $finalSt = $s2
    for ($i = 0; $i -lt 180; $i++) {
        Start-Sleep -Seconds 2
        $finalSt = (Invoke-RestMethod "http://localhost:5000/api/analysis/$sid2/status").session
        if ($finalSt.status -in @("Completed", "Failed", "Stopped")) { break }
    }
    $workerMemMb = [math]::Round(((Get-Process -Id $workerProc.Id).WorkingSet64 / 1MB), 1)
    Write-Host "Replay finished: status=$($finalSt.status) frames=$($finalSt.processedFrames)/$($finalSt.totalFrames) uniqueTracked=$($finalSt.uniqueTrackedIds) crossed=$($finalSt.crossedCount) in=$($finalSt.incomingCount) out=$($finalSt.outgoingCount) workerRAM=${workerMemMb}MB"
    if ($finalSt.status -ne "Completed") { throw "Expected Completed, got $($finalSt.status): $($finalSt.error)" }

    Write-Host "`n=== 9. Verify PostgreSQL, Snapshots, CSV Export & Session History ===" -ForegroundColor Cyan
    $sessList = Invoke-RestMethod "http://localhost:5000/api/sessions?limit=5"
    $matchedSess = $sessList.sessions | Where-Object { $_.session_id -eq $sid2 }
    Write-Host "Session History row: $($matchedSess | ConvertTo-Json -Compress)"

    $eventsRes = Invoke-RestMethod "http://localhost:5000/api/events?limit=5"
    $snapEvent = $eventsRes.events | Where-Object { $_.snapshot_filename } | Select-Object -First 1
    if ($snapEvent) {
        $snapHttp = (Invoke-WebRequest -Uri "http://localhost:5000/api/snapshots/$($snapEvent.snapshot_filename)" -UseBasicParsing).StatusCode
        Write-Host "Verified snapshot HTTP=$snapHttp for $($snapEvent.snapshot_filename)"
    }

    $csvResp = Invoke-WebRequest -Uri "http://localhost:5000/api/events/export?limit=10" -UseBasicParsing
    Write-Host "CSV export HTTP=$($csvResp.StatusCode) bytes=$($csvResp.RawContentLength)"
} finally {
    if ($vid) {
        Invoke-RestMethod -Method Delete -Uri "http://localhost:5000/api/videos/$vid" | Out-Null
        Write-Host "Cleaned up uploaded videoId=$vid"
    }
    if (Test-Path $tmpTxt) { Remove-Item $tmpTxt -Force }
    if ($workerProc -and !$workerProc.HasExited) { Stop-Process -Id $workerProc.Id -Force }
}
Write-Host "`nALL E2E CHECKS PASSED." -ForegroundColor Green
