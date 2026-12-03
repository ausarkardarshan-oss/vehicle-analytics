const VEHICLE_TYPES = ["Car", "Motorcycle", "Bicycle", "Bus", "Truck", "Other"];
const VEHICLE_COLORS = [
  "White",
  "Black",
  "Silver",
  "Gray",
  "Red",
  "Blue",
  "Green",
  "Yellow",
  "Brown",
  "Other",
];
const DIRECTIONS = ["Incoming", "Outgoing"];

function buildWhereClause(filters = {}) {
  const conditions = [];
  const params = [];

  if (filters.startDate) {
    params.push(filters.startDate);
    conditions.push(`event_timestamp >= $${params.length}::timestamptz`);
  }
  if (filters.endDate) {
    params.push(filters.endDate);
    conditions.push(`event_timestamp <= $${params.length}::timestamptz`);
  }
  if (filters.vehicleType) {
    params.push(filters.vehicleType);
    conditions.push(`vehicle_type = $${params.length}`);
  }
  if (filters.vehicleColor) {
    params.push(filters.vehicleColor);
    conditions.push(`vehicle_color = $${params.length}`);
  }
  if (filters.direction) {
    params.push(filters.direction);
    conditions.push(`direction = $${params.length}`);
  }
  if (filters.trackingId !== undefined) {
    params.push(filters.trackingId);
    conditions.push(`tracking_id = $${params.length}`);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
  return { whereSql, params };
}

export function createAnalyticsService(dbPool) {
  return {
    async getTotalCount(filters) {
      const { whereSql, params } = buildWhereClause(filters);
      const { rows } = await dbPool.query(
        `SELECT COUNT(*)::int AS total FROM vehicle_events ${whereSql}`,
        params
      );
      return { total: rows[0]?.total ?? 0 };
    },

    async getCountsByType(filters) {
      const { whereSql, params } = buildWhereClause(filters);
      const { rows } = await dbPool.query(
        `SELECT vehicle_type AS type, COUNT(*)::int AS count
         FROM vehicle_events ${whereSql}
         GROUP BY vehicle_type`,
        params
      );
      const map = Object.fromEntries(VEHICLE_TYPES.map((t) => [t, 0]));
      for (const row of rows) {
        map[row.type] = row.count;
      }
      return VEHICLE_TYPES.map((type) => ({ type, count: map[type] }));
    },

    async getCountsByColor(filters) {
      const { whereSql, params } = buildWhereClause(filters);
      const { rows } = await dbPool.query(
        `SELECT vehicle_color AS color, COUNT(*)::int AS count
         FROM vehicle_events ${whereSql}
         GROUP BY vehicle_color`,
        params
      );
      const map = Object.fromEntries(VEHICLE_COLORS.map((c) => [c, 0]));
      for (const row of rows) {
        map[row.color] = row.count;
      }
      return VEHICLE_COLORS.map((color) => ({ color, count: map[color] }));
    },

    async getDirectionCounts(filters) {
      const { whereSql, params } = buildWhereClause(filters);
      const { rows } = await dbPool.query(
        `SELECT direction, COUNT(*)::int AS count
         FROM vehicle_events ${whereSql}
         GROUP BY direction`,
        params
      );
      const map = Object.fromEntries(DIRECTIONS.map((d) => [d, 0]));
      for (const row of rows) {
        map[row.direction] = row.count;
      }
      return {
        incoming: map.Incoming,
        outgoing: map.Outgoing,
        breakdown: DIRECTIONS.map((direction) => ({ direction, count: map[direction] })),
      };
    },

    async getSummary(filters) {
      const [totalObj, byType, byColor, directions] = await Promise.all([
        this.getTotalCount(filters),
        this.getCountsByType(filters),
        this.getCountsByColor(filters),
        this.getDirectionCounts(filters),
      ]);
      return {
        totalVehicles: totalObj.total,
        byType,
        byColor,
        directions,
      };
    },

    async getDailyAnalytics(filters) {
      const { whereSql, params } = buildWhereClause(filters);
      const { rows } = await dbPool.query(
        `SELECT
           TO_CHAR(DATE_TRUNC('day', event_timestamp AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE direction = 'Incoming')::int AS incoming,
           COUNT(*) FILTER (WHERE direction = 'Outgoing')::int AS outgoing
         FROM vehicle_events
         ${whereSql}
         GROUP BY DATE_TRUNC('day', event_timestamp AT TIME ZONE 'UTC')
         ORDER BY DATE_TRUNC('day', event_timestamp AT TIME ZONE 'UTC') ASC`,
        params
      );
      return rows;
    },

    async getHourlyAnalytics(filters) {
      const { whereSql, params } = buildWhereClause(filters);
      const { rows } = await dbPool.query(
        `SELECT
           TO_CHAR(DATE_TRUNC('hour', event_timestamp AT TIME ZONE 'UTC'), 'YYYY-MM-DD HH24:00') AS hour,
           COUNT(*)::int AS total,
           COUNT(*) FILTER (WHERE direction = 'Incoming')::int AS incoming,
           COUNT(*) FILTER (WHERE direction = 'Outgoing')::int AS outgoing
         FROM vehicle_events
         ${whereSql}
         GROUP BY DATE_TRUNC('hour', event_timestamp AT TIME ZONE 'UTC')
         ORDER BY DATE_TRUNC('hour', event_timestamp AT TIME ZONE 'UTC') ASC`,
        params
      );
      return rows;
    },

    async getRecentEvents({ page = 1, limit = 20, sortOrder = "desc", ...filters }) {
      const { whereSql, params } = buildWhereClause(filters);
      const offset = (page - 1) * limit;
      const orderDir = sortOrder === "asc" ? "ASC" : "DESC";

      const countQuery = dbPool.query(
        `SELECT COUNT(*)::int AS total FROM vehicle_events ${whereSql}`,
        params
      );

      const dataParams = [...params, limit, offset];
      const dataQuery = dbPool.query(
        `SELECT
           id,
           session_id,
           tracking_id,
           vehicle_type,
           vehicle_color,
           direction,
           confidence::float8 AS confidence,
           source_mode,
           first_seen_at,
           last_seen_at,
           snapshot_filename,
           event_timestamp,
           created_at
         FROM vehicle_events
         ${whereSql}
         ORDER BY event_timestamp ${orderDir}, id ${orderDir}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        dataParams
      );

      const [countRes, dataRes] = await Promise.all([countQuery, dataQuery]);
      const total = countRes.rows[0]?.total ?? 0;

      return {
        events: dataRes.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },

    async exportEventsCsv({ sortOrder = "desc", ...filters }) {
      const { whereSql, params } = buildWhereClause(filters);
      const orderDir = sortOrder === "asc" ? "ASC" : "DESC";
      const { rows } = await dbPool.query(
        `SELECT
           id,
           session_id,
           tracking_id,
           vehicle_type,
           vehicle_color,
           direction,
           confidence::float8 AS confidence,
           source_mode,
           event_timestamp
         FROM vehicle_events
         ${whereSql}
         ORDER BY event_timestamp ${orderDir}, id ${orderDir}
         LIMIT 10000`,
        params
      );

      const escapeCsv = (val) => {
        const s = String(val ?? "");
        const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
        return `"${safe.replace(/"/g, '""')}"`;
      };

      const headers = [
        "id",
        "session_id",
        "tracking_id",
        "vehicle_type",
        "vehicle_color",
        "direction",
        "confidence",
        "source_mode",
        "event_timestamp",
      ];
      const lines = [headers.join(",")];
      for (const r of rows) {
        lines.push(
          [
            r.id,
            r.session_id,
            r.tracking_id,
            r.vehicle_type,
            r.vehicle_color,
            r.direction,
            r.confidence,
            r.source_mode,
            r.event_timestamp instanceof Date
              ? r.event_timestamp.toISOString()
              : r.event_timestamp,
          ]
            .map(escapeCsv)
            .join(",")
        );
      }
      return lines.join("\r\n");
    },

    async getSessions({ page = 1, limit = 20 }) {
      const offset = (page - 1) * limit;
      const countQuery = dbPool.query(
        `SELECT COUNT(*)::int AS total FROM (
           SELECT session_id FROM vehicle_events
           UNION
           SELECT session_id FROM analysis_sessions
         ) s`
      );
      const dataQuery = dbPool.query(
        `WITH event_agg AS (
           SELECT
             session_id,
             MAX(source_mode) AS source_mode,
             MIN(event_timestamp) AS first_event_at,
             MAX(event_timestamp) AS last_event_at,
             COUNT(*)::int AS total_vehicles,
             COUNT(*) FILTER (WHERE vehicle_type = 'Car')::int AS cars,
             COUNT(*) FILTER (WHERE vehicle_type IN ('Motorcycle', 'Bicycle'))::int AS two_wheelers,
             COUNT(*) FILTER (WHERE vehicle_type = 'Bus')::int AS buses,
             COUNT(*) FILTER (WHERE vehicle_type = 'Truck')::int AS trucks,
             COUNT(*) FILTER (WHERE direction = 'Incoming')::int AS incoming,
             COUNT(*) FILTER (WHERE direction = 'Outgoing')::int AS outgoing
           FROM vehicle_events
           GROUP BY session_id
         )
         SELECT
           COALESCE(a.session_id, e.session_id) AS session_id,
           a.video_filename,
           COALESCE(a.status, 'Recorded') AS status,
           COALESCE(a.duration_sec::float8, 0) AS duration_sec,
           COALESCE(a.unique_tracked_ids, e.total_vehicles, 0) AS unique_tracked_ids,
           COALESCE(a.source_mode, e.source_mode, 'cpu-yolo') AS source_mode,
           COALESCE(a.started_at, e.first_event_at) AS started_at,
           COALESCE(a.ended_at, e.last_event_at) AS ended_at,
           COALESCE(e.total_vehicles, 0) AS total_vehicles,
           COALESCE(e.cars, 0) AS cars,
           COALESCE(e.two_wheelers, 0) AS two_wheelers,
           COALESCE(e.buses, 0) AS buses,
           COALESCE(e.trucks, 0) AS trucks,
           COALESCE(e.incoming, 0) AS incoming,
           COALESCE(e.outgoing, 0) AS outgoing
         FROM event_agg e
         FULL OUTER JOIN analysis_sessions a ON a.session_id = e.session_id
         ORDER BY COALESCE(a.ended_at, a.started_at, e.last_event_at) DESC
         LIMIT $1 OFFSET $2`,
        [limit, offset]
      );
      const [countRes, dataRes] = await Promise.all([countQuery, dataQuery]);
      const total = countRes.rows[0]?.total ?? 0;
      return {
        sessions: dataRes.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },
  };
}
