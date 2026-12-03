# Database Schema Documentation

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    ANALYSIS_SESSIONS ||--o{ VEHICLE_EVENTS : "records"
    ANALYSIS_SESSIONS {
        varchar_64 session_id PK "Unique session ID"
        varchar_64 video_id "Uploaded video UUID (nullable for RTSP)"
        varchar_255 video_filename "Original uploaded filename"
        varchar_32 source_mode "cpu-yolo or deepstream"
        varchar_32 status "Initializing, Processing, Paused, Completed, Stopped, Failed"
        numeric_10_2 duration_sec "Video duration in seconds"
        integer total_frames "Total video frames"
        integer processed_frames "Frames processed"
        integer unique_tracked_ids "Distinct tracker IDs assigned"
        integer crossed_count "Total virtual-line crossings"
        timestamptz started_at "Session start timestamp"
        timestamptz ended_at "Session end timestamp"
        text error_message "Failure details if any"
    }
    VEHICLE_EVENTS {
        bigserial id PK "Auto-increment primary key"
        varchar_64 session_id UK "Session ID (part of unique dedup key)"
        integer tracking_id UK "Tracker-assigned vehicle ID within session"
        varchar_32 vehicle_type "CHECK: Car, Motorcycle, Bicycle, Bus, Truck, Other"
        varchar_32 vehicle_color "CHECK: White, Black, Silver, Gray, Red, Blue, Green, Yellow, Brown, Other"
        varchar_16 direction UK "CHECK: Incoming, Outgoing"
        numeric_5_4 confidence "CHECK: 0.0000 to 1.0000"
        varchar_32 source_mode "Default: cpu-yolo (or deepstream)"
        timestamptz first_seen_at "First detection time of tracked vehicle"
        timestamptz last_seen_at "Last detection time prior to crossing"
        varchar_128 snapshot_filename "Saved JPEG crop filename"
        timestamptz event_timestamp "UTC timestamp when vehicle crossed virtual line"
        timestamptz created_at "Database insertion timestamp (DEFAULT NOW())"
    }
```

---

## 2. Migrations & Constraints

Defined in [database/init.sql](../../database/init.sql) and incremental migrations under `database/migrations/`:
1. `001_create_vehicle_events.sql` — Initial `vehicle_events` table, CHECK constraints, indexes, and `uq_vehicle_events_session_track_dir UNIQUE (session_id, tracking_id, direction)`.
2. `002_expand_vehicle_types_and_colors.sql` — Non-destructively expands `CHECK` constraints to include `Bicycle` and `Brown`.
3. `003_sessions_and_event_metadata.sql` — Adds `first_seen_at`, `last_seen_at`, `snapshot_filename` to `vehicle_events` and creates `analysis_sessions` + `idx_analysis_sessions_started_at`.

Duplicate crossing events within any session are prevented at both the tracker/counter layer (`_counted_ids`) and PostgreSQL (`ON CONFLICT (session_id, tracking_id, direction) DO NOTHING`).
