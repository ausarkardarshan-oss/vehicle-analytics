-- =============================================================================
-- Real-Time Vehicle Analytics Pipeline - PostgreSQL Initialization Schema
-- =============================================================================

CREATE TABLE IF NOT EXISTS vehicle_events (
    id              BIGSERIAL PRIMARY KEY,
    session_id      VARCHAR(64)  NOT NULL,
    tracking_id     INTEGER      NOT NULL,
    vehicle_type    VARCHAR(32)  NOT NULL CHECK (
                        vehicle_type IN ('Car', 'Motorcycle', 'Bus', 'Truck', 'Other')
                    ),
    vehicle_color   VARCHAR(32)  NOT NULL CHECK (
                        vehicle_color IN ('White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Yellow', 'Other')
                    ),
    direction       VARCHAR(16)  NOT NULL CHECK (
                        direction IN ('Incoming', 'Outgoing')
                    ),
    confidence      NUMERIC(5,4) NOT NULL CHECK (
                        confidence >= 0.0 AND confidence <= 1.0
                    ),
    source_mode     VARCHAR(32)  NOT NULL DEFAULT 'cpu-yolo',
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
