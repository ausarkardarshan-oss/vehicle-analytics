# Database Schema Documentation

## 1. Entity-Relationship Diagram

```mermaid
erDiagram
    VEHICLE_EVENTS {
        bigserial id PK "Auto-increment primary key"
        varchar_64 session_id UK "Pipeline run UUID (part of unique dedup key)"
        integer tracking_id UK "Tracker-assigned vehicle ID within session"
        varchar_32 vehicle_type "CHECK: Car, Motorcycle, Bus, Truck, Other"
        varchar_32 vehicle_color "CHECK: White, Black, Silver, Gray, Red, Blue, Green, Yellow, Other"
        varchar_16 direction UK "CHECK: Incoming, Outgoing"
        numeric_5_4 confidence "CHECK: 0.0000 to 1.0000"
        varchar_32 source_mode "Default: cpu-yolo (or deepstream)"
        timestamptz event_timestamp "UTC timestamp when vehicle crossed virtual line"
        timestamptz created_at "Database insertion timestamp (DEFAULT NOW())"
    }
```

---

## 2. Constraints & Indexes

Defined in [database/init.sql](../../database/init.sql) and [database/migrations/001_create_vehicle_events.sql](../../database/migrations/001_create_vehicle_events.sql):

- **Primary Key:** `vehicle_events_pkey (id)`
- **Duplicate Prevention Constraint:**
  - `uq_vehicle_events_session_track_dir UNIQUE (session_id, tracking_id, direction)`
  - Paired with `INSERT INTO vehicle_events (...) VALUES (...) ON CONFLICT (session_id, tracking_id, direction) DO NOTHING` in [db_writer.py](../../ai-engine/cpu-pipeline/db_writer.py).
  - Prevents duplicate rows for the same tracked vehicle crossing in the same direction within a pipeline session, while still allowing fresh `tracking_id` sequences (`1, 2, ...`) when the AI engine is restarted.
- **Indexes:**
  - `idx_vehicle_events_event_timestamp` (`event_timestamp DESC`) — Accelerates recent events pagination and date-range filtering.
  - `idx_vehicle_events_vehicle_type` (`vehicle_type`) — Accelerates per-category count queries.
  - `idx_vehicle_events_vehicle_color` (`vehicle_color`) — Accelerates color distribution queries.
  - `idx_vehicle_events_direction` (`direction`) — Accelerates incoming/outgoing aggregations.
