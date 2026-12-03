const ALLOWED_TYPES = new Set(["Car", "Motorcycle", "Bicycle", "Bus", "Truck", "Other"]);
const ALLOWED_COLORS = new Set([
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
]);
const ALLOWED_DIRECTIONS = new Set(["Incoming", "Outgoing"]);

function parseOptionalIsoDate(raw, fieldName) {
  if (raw === undefined || raw === "") {
    return { value: undefined };
  }
  const date = new Date(String(raw));
  if (Number.isNaN(date.getTime())) {
    return { error: `Invalid ${fieldName}: must be a valid ISO-8601 date/time.` };
  }
  return { value: date.toISOString() };
}

export function validateAnalyticsQuery(req, res, next) {
  const { startDate, endDate, vehicleType, vehicleColor, direction, trackingId, sortOrder } = req.query;

  const parsedStart = parseOptionalIsoDate(startDate, "startDate");
  if (parsedStart.error) {
    return res.status(400).json({ error: parsedStart.error });
  }

  const parsedEnd = parseOptionalIsoDate(endDate, "endDate");
  if (parsedEnd.error) {
    return res.status(400).json({ error: parsedEnd.error });
  }

  if (parsedStart.value && parsedEnd.value && parsedStart.value > parsedEnd.value) {
    return res.status(400).json({ error: "startDate cannot be later than endDate." });
  }

  if (vehicleType !== undefined && vehicleType !== "" && !ALLOWED_TYPES.has(String(vehicleType))) {
    return res.status(400).json({
      error: `Invalid vehicleType. Allowed: ${Array.from(ALLOWED_TYPES).join(", ")}`,
    });
  }

  if (
    vehicleColor !== undefined &&
    vehicleColor !== "" &&
    !ALLOWED_COLORS.has(String(vehicleColor))
  ) {
    return res.status(400).json({
      error: `Invalid vehicleColor. Allowed: ${Array.from(ALLOWED_COLORS).join(", ")}`,
    });
  }

  if (direction !== undefined && direction !== "" && !ALLOWED_DIRECTIONS.has(String(direction))) {
    return res.status(400).json({
      error: `Invalid direction. Allowed: ${Array.from(ALLOWED_DIRECTIONS).join(", ")}`,
    });
  }

  let parsedTrackingId;
  if (trackingId !== undefined && trackingId !== "") {
    parsedTrackingId = Number.parseInt(String(trackingId), 10);
    if (!Number.isInteger(parsedTrackingId) || parsedTrackingId < 0) {
      return res.status(400).json({ error: "Invalid trackingId: must be a non-negative integer." });
    }
  }

  let normalizedSortOrder = "desc";
  if (sortOrder !== undefined && sortOrder !== "") {
    const lower = String(sortOrder).toLowerCase();
    if (lower !== "asc" && lower !== "desc") {
      return res.status(400).json({ error: "Invalid sortOrder. Allowed: asc, desc" });
    }
    normalizedSortOrder = lower;
  }

  req.validatedFilters = {
    startDate: parsedStart.value,
    endDate: parsedEnd.value,
    vehicleType: vehicleType ? String(vehicleType) : undefined,
    vehicleColor: vehicleColor ? String(vehicleColor) : undefined,
    direction: direction ? String(direction) : undefined,
    trackingId: parsedTrackingId,
    sortOrder: normalizedSortOrder,
  };

  return next();
}

export function validatePaginationQuery(req, res, next) {
  const rawPage = req.query.page ?? "1";
  const rawLimit = req.query.limit ?? "20";

  const page = Number.parseInt(String(rawPage), 10);
  const limit = Number.parseInt(String(rawLimit), 10);

  if (!Number.isInteger(page) || page < 1) {
    return res.status(400).json({ error: "Invalid page: must be a positive integer." });
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ error: "Invalid limit: must be an integer between 1 and 100." });
  }

  req.pagination = { page, limit };
  return next();
}
