export function notFoundHandler(req, res) {
  res.status(404).json({
    error: "Endpoint not found",
    path: req.originalUrl,
  });
}

export function errorHandler(err, req, res, _next) {
  console.error("Unhandled API error:", err);
  const status = err.statusCode || 500;
  res.status(status).json({
    error: status === 500 ? "Internal server error" : err.message,
  });
}
