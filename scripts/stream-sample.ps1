<#
.SYNOPSIS
    Streams a local MP4 video file in a continuous loop to MediaMTX over RTSP.
.PARAMETER VideoPath
    Path to the local MP4 file (e.g., .\sample-traffic.mp4).
.PARAMETER RtspUrl
    Target MediaMTX RTSP publish URL. Defaults to rtsp://localhost:8554/traffic.
.PARAMETER Transcode
    Re-encode video to H.264 (ultrafast) instead of stream copy. Useful if source MP4 is not H.264.
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$VideoPath,

    [string]$RtspUrl = "rtsp://localhost:8554/traffic",

    [switch]$Transcode
)

if (-not (Test-Path -LiteralPath $VideoPath)) {
    Write-Error "Video file not found: $VideoPath"
    exit 1
}

$ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
if (-not $ffmpegCmd) {
    $wingetBin = Get-ChildItem "$env:LOCALAPPDATA\Microsoft\WinGet\Packages\Gyan.FFmpeg*\*\bin" -Directory -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
    if ($wingetBin -and (Test-Path (Join-Path $wingetBin "ffmpeg.exe"))) {
        $env:Path = "$wingetBin;$env:Path"
        $ffmpegCmd = Get-Command ffmpeg -ErrorAction SilentlyContinue
    }
}
if (-not $ffmpegCmd) {
    Write-Error "ffmpeg is not installed or not in PATH. Open a new terminal or refresh PATH."
    exit 1
}

Write-Host "Streaming '$VideoPath' -> '$RtspUrl' (Press Ctrl+C to stop)..." -ForegroundColor Cyan

if ($Transcode) {
    & ffmpeg -re -stream_loop -1 -i $VideoPath `
        -c:v libx264 -preset ultrafast -tune zerolatency -pix_fmt yuv420p `
        -an -f rtsp -rtsp_transport tcp $RtspUrl
} else {
    & ffmpeg -re -stream_loop -1 -i $VideoPath `
        -c:v copy -an -f rtsp -rtsp_transport tcp $RtspUrl
}
