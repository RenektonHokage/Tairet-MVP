import { Request, Response, NextFunction } from "express";
import { logger } from "../utils/logger";
import { getRequestId } from "./requestId";

export interface AppError extends Error {
  statusCode?: number;
}

export function errorHandler(
  err: AppError,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal Server Error";
  const requestId = getRequestId(req);
  const url = req.originalUrl || req.path;
  const path = url.split("?", 1)[0];
  // JSON parsing can fail before Event authentication. Its error message/stack
  // may include the first characters of a name, document or other request data.
  if (/^\/panel\/events\/[^/]+\/canonical(?:\/|$)/i.test(path)) {
    logger.error("Event panel request failed", { requestId, method: req.method, path, statusCode });
    res.setHeader("Cache-Control", "no-store");
    return res.status(statusCode).json({ error: statusCode < 500 ? "invalid_panel_request" : "panel_unavailable" });
  }

  logger.error("Unhandled request error", {
    requestId,
    method: req.method,
    path: url,
    statusCode,
    errorName: err.name,
    errorMessage: message,
    ...(statusCode >= 500 && err.stack ? { stack: err.stack } : {}),
  });

  res.status(statusCode).json({
    error: message,
    ...(process.env.NODE_ENV === "development" && { stack: err.stack }),
  });
}

