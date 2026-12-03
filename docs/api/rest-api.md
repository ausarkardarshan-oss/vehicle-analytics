# REST API Documentation

**Base URL:** `http://localhost:5000/api`  
**CORS Origin:** Configured via `CORS_ORIGIN` in `.env` (default `http://localhost:5173`).

---

## Common Query Filters

Supported on `/analytics/*` and `/events`:

| Parameter | Type | Validation / Allowed Values |
| :--- | :--- | :--- |
| `startDate` | ISO-8601 string | Valid date/time; must be `<= endDate` |
| `endDate` | ISO-8601 string | Valid date/time; must be `>= startDate` |
| `vehicleType` | string | `Car`, `Motorcycle`, `Bus`, `Truck`, `Other` |
| `vehicleColor` | string | `White`, `Black`, `Silver`, `Gray`, `Red`, `Blue`, `Green`, `Yellow`, `Other` |
| `direction` | string | `Incoming`, `Outgoing` |

Invalid parameters return **`400 Bad Request`** with `{ "error": "..." }`.

---

## Endpoints

### 1. `GET /api/health`
Checks Express API and PostgreSQL connectivity (`SELECT 1`).
- **200 OK:**
  ```json
  {
    "status": "ok",
    "database": "connected",
    "timestamp": "2026-12-03T15:56:07.824Z"
  }
  ```
- **503 Service Unavailable:** Returned if PostgreSQL is unreachable.

### 2. `GET /api/analytics/summary`
Returns combined totals, type counts, color distribution, and incoming/outgoing breakdown.
- **200 OK (example from live verification):**
  ```json
  {
    "totalVehicles": 3,
    "byType": [
      { "type": "Car", "count": 3 },
      { "type": "Motorcycle", "count": 0 },
      { "type": "Bus", "count": 0 },
      { "type": "Truck", "count": 0 },
      { "type": "Other", "count": 0 }
    ],
    "byColor": [
      { "color": "White", "count": 3 },
      { "color": "Black", "count": 0 }
    ],
    "directions": {
      "incoming": 1,
      "outgoing": 2,
      "breakdown": [
        { "direction": "Incoming", "count": 1 },
        { "direction": "Outgoing", "count": 2 }
      ]
    }
  }
  ```

### 3. `GET /api/analytics/total`
Returns `{ "total": <number> }`.

### 4. `GET /api/analytics/by-type`
Returns `{ "items": [ { "type": "Car", "count": 3 }, ... ] }`.

### 5. `GET /api/analytics/by-color`
Returns `{ "items": [ { "color": "White", "count": 3 }, ... ] }`.

### 6. `GET /api/analytics/directions`
Returns `{ "incoming": 1, "outgoing": 2, "breakdown": [...] }`.

### 7. `GET /api/analytics/daily`
Returns UTC day-by-day crossing totals:
```json
{
  "items": [
    { "date": "2026-12-03", "total": 3, "incoming": 1, "outgoing": 2 }
  ]
}
```

### 8. `GET /api/events`
Returns paginated vehicle crossing events ordered by `event_timestamp DESC, id DESC`.
- **Additional Query Params:** `page` (integer `>= 1`, default `1`), `limit` (integer `1..100`, default `20`).
- **200 OK:**
  ```json
  {
    "events": [
      {
        "id": "2",
        "session_id": "e62fea50c23f4c20",
        "tracking_id": 3,
        "vehicle_type": "Car",
        "vehicle_color": "White",
        "direction": "Incoming",
        "confidence": 0.4419,
        "source_mode": "cpu-yolo",
        "event_timestamp": "2026-12-03T10:47:08.848Z",
        "created_at": "2026-12-03T10:47:08.85Z"
      }
    ],
    "pagination": {
      "page": 1,
      "limit": 20,
      "total": 3,
      "totalPages": 1
    }
  }
  ```

### 9. `GET /api/stream/status`
Queries MediaMTX's control API (`/v3/paths/get/traffic` and `traffic_annotated`) and returns live stream state:
```json
{
  "path": "traffic",
  "serverReachable": true,
  "online": true,
  "ready": true,
  "annotatedReady": false,
  "bytesReceived": 438068,
  "readerCount": 1,
  "rtspUrl": "rtsp://localhost:8554/traffic",
  "hlsUrl": "http://localhost:8888/traffic/index.m3u8",
  "statusMessage": "Live stream active"
}
```
