const VEHICLE_TYPES = ["Car", "Motorcycle", "Bus", "Truck", "Other"];
const VEHICLE_COLORS = [
  "White",
  "Black",
  "Silver",
  "Gray",
  "Red",
  "Blue",
  "Green",
  "Yellow",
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

    async getRecentEvents({ page = 1, limit = 20, ...filters }) {
      const { whereSql, params } = buildWhereClause(filters);
      const offset = (page - 1) * limit;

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
           event_timestamp,
           created_at
         FROM vehicle_events
         ${whereSql}
         ORDER BY event_timestamp DESC, id DESC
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
  };
}
