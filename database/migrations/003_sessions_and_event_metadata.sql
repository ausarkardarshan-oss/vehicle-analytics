-- Migration 003: Add event lifecycle metadata + analysis_sessions table (non-destructive).

ALTER TABLE vehicle_events
    ADD COLUMN IF NOT EXISTS first_seen_at TIMESTAMPTZ;

ALTER TABLE vehicle_events
    ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

ALTER TABLE vehicle_events
    ADD COLUMN IF NOT EXISTS snapshot_filename VARCHAR(128);

CREATE TABLE IF NOT EXISTS analysis_sessions (
    session_id          VARCHAR(64) PRIMARY KEY,
    video_id            VARCHAR(64),
    video_filename      VARCHAR(255),
    source_mode         VARCHAR(32) NOT NULL DEFAULT 'cpu-yolo',
    status              VARCHAR(32) NOT NULL,
    duration_sec        NUMERIC(10,2) NOT NULL DEFAULT 0,
    total_frames        INTEGER NOT NULL DEFAULT 0,
    processed_frames    INTEGER NOT NULL DEFAULT 0,
    unique_tracked_ids  INTEGER NOT NULL DEFAULT 0,
    crossed_count       INTEGER NOT NULL DEFAULT 0,
    started_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at            TIMESTAMPTZ,
    error_message       TEXT
);

CREATE INDEX IF NOT EXISTS idx_analysis_sessions_started_at
    ON analysis_sessions (started_at DESC);
