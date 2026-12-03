import { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, FileVideo, Trash2, UploadCloud } from "lucide-react";
import { analyticsApi } from "../services/api";

const ALLOWED_EXTENSIONS = [".mp4", ".avi", ".mov"];
const MAX_UPLOAD_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB || 150);

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** idx).toFixed(2)} ${units[idx]}`;
}

export function VideoUploader({ uploadedVideos, activeVideo, onUploaded, onSelectVideo, onDeleted }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const validateAndSetFile = (file) => {
    setError("");
    setSuccessMsg("");
    if (!file) return false;
    const dotIdx = file.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : "";
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setSelectedFile(null);
      setError("Unsupported file format. Please choose an MP4, AVI, or MOV video.");
      return false;
    }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setSelectedFile(null);
      setError(`File exceeds ${MAX_UPLOAD_MB} MB limit (${formatBytes(file.size)}).`);
      return false;
    }
    setSelectedFile(file);
    return true;
  };

  const handleUpload = async () => {
    if (!selectedFile || uploading) return;
    setUploading(true);
    setProgress(0);
    setError("");
    setSuccessMsg("");
    try {
      const res = await analyticsApi.uploadVideo(selectedFile, setProgress);
      setSuccessMsg(`Uploaded "${res.video.originalName}" — ready for Run Analysis.`);
      setSelectedFile(null);
      if (inputRef.current) inputRef.current.value = "";
      onUploaded(res.video);
    } catch (err) {
      setError(err.message || "Failed to upload video.");
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (videoId) => {
    setError("");
    try {
      await analyticsApi.deleteVideo(videoId);
      onDeleted(videoId);
    } catch (err) {
      setError(err.message || "Failed to delete temporary video.");
    }
  };

  return (
    <section className="card" aria-label="Video Upload">
      <div className="stream-header">
        <div>
          <h3>Upload Video for Analysis</h3>
          <p className="muted-sm">
            Supported: MP4, AVI, MOV (max {MAX_UPLOAD_MB} MB). Processing starts only when you click
            Run Analysis.
          </p>
        </div>
      </div>

      <div
        className={`dropzone ${dragging ? "dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          validateAndSetFile(e.dataTransfer.files?.[0]);
        }}
      >
        <UploadCloud size={32} className="text-cyan" />
        <div>
          <strong>Drag and drop a traffic video here</strong>
          <div className="muted-sm">or browse from your computer</div>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".mp4,.avi,.mov,video/mp4,video/x-msvideo,video/quicktime"
          hidden
          onChange={(e) => validateAndSetFile(e.target.files?.[0])}
        />
        <button
          type="button"
          className="btn-secondary"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
        >
          Browse Video
        </button>
      </div>

      {selectedFile && (
        <div className="selected-file-bar">
          <div className="file-info">
            <FileVideo size={18} />
            <div>
              <div>{selectedFile.name}</div>
              <div className="muted-sm">{formatBytes(selectedFile.size)}</div>
            </div>
          </div>
          <button type="button" className="btn-primary" onClick={handleUpload} disabled={uploading}>
            {uploading ? `Uploading ${progress}%` : "Upload Video"}
          </button>
        </div>
      )}

      {uploading && (
        <div className="progress-track" aria-label="Upload progress">
          <div className="progress-fill" style={{ width: `${progress}%` }} />
        </div>
      )}

      {error && (
        <div className="error-banner" style={{ margin: "12px 0 0" }} role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="success-banner" role="status">
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {uploadedVideos.length > 0 && (
        <div className="uploaded-list">
          <div className="meta-label" style={{ marginBottom: 6 }}>
            Uploaded Videos ({uploadedVideos.length})
          </div>
          {uploadedVideos.map((v) => (
            <div
              key={v.videoId}
              className={`uploaded-item ${activeVideo?.videoId === v.videoId ? "active" : ""}`}
            >
              <button
                type="button"
                className="uploaded-select"
                onClick={() => onSelectVideo(v)}
              >
                <FileVideo size={16} />
                <span>{v.originalName}</span>
                <span className="muted-sm">({formatBytes(v.sizeBytes)})</span>
              </button>
              <button
                type="button"
                className="btn-icon"
                onClick={() => handleDelete(v.videoId)}
                title="Remove temporary video"
                aria-label={`Delete ${v.originalName}`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
