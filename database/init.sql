-- =============================================================================
-- Real-Time Vehicle Analytics Pipeline - PostgreSQL Initialization Schema
-- =============================================================================

CREATE TABLE IF NOT EXISTS vehicle_events (
    id              BIGSERIAL PRIMARY KEY,
    session_id      VARCHAR(64)  NOT NULL,
    tracking_id     INTEGER      NOT NULL,
    vehicle_type    VARCHAR(32)  NOT NULL CHECK (
                        vehicle_type IN ('Car', 'Motorcycle', 'Bicycle', 'Bus', 'Truck', 'Other')
                    ),
    vehicle_color   VARCHAR(32)  NOT NULL CHECK (
                        vehicle_color IN ('White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Yellow', 'Brown', 'Other')
                    ),
    direction       VARCHAR(16)  NOT NULL CHECK (
                        direction IN ('Incoming', 'Outgoing')
                    ),
    confidence      NUMERIC(5,4) NOT NULL CHECK (
                        confidence >= 0.0 AND confidence <= 1.0
                    ),
    source_mode     VARCHAR(32)  NOT NULL DEFAULT 'cpu-yolo',
    first_seen_at   TIMESTAMPTZ,
    last_seen_at    TIMESTAMPTZ,
    snapshot_filename VARCHAR(128),
    event_timestamp TIMESTAMPTZ  NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),

    -- Prevent duplicate crossing event insertion for the same vehicle in a session
    CONSTRAINT uq_vehicle_events_session_track_dir
        UNIQUE (session_id, tracking_id, direction)
);

-- Indexes for dashboard analytics & time-range filtering
CREATE INDEX IF NOT EXISTS idx_vehicle_events_event_timestamp
    ON vehicle_events (event_timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_vehicle_events_vehicle_type
    ON vehicle_events (vehicle_type);

CREATE INDEX IF NOT EXISTS idx_vehicle_events_vehicle_color
    ON vehicle_events (vehicle_color);

CREATE INDEX IF NOT EXISTS idx_vehicle_events_direction
    ON vehicle_events (direction);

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
