import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Application error carrying a stable machine-readable code, mirroring the
 * error envelope contract agreed for the backend API.
 */
export class AppError extends Error {
  constructor(statusCode, code, message, details = undefined) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function mapBodyParserError(error) {
  if (error?.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON_BODY', 'The request body is not valid JSON.');
  }
  if (error?.type === 'entity.too.large') {
    return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request body exceeds the allowed size.');
  }
  return null;
}

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: 'The requested resource was not found.',
    },
    meta: {
      requestId: res.locals.requestId,
    },
  });
}

export function errorHandler(error, req, res, _next) {
  if (res.headersSent) {
    logger.error('Headers already sent; delegating to the default handler.', {
      requestId: res.locals.requestId,
      errorMessage: error?.message,
    });
    _next(error);
    return;
  }

  const appError = error instanceof AppError
    ? error
    : (mapBodyParserError(error) ?? new AppError(
      500,
      'INTERNAL_ERROR',
      env.isProduction
        ? 'An unexpected error occurred.'
        : `An unexpected error occurred: ${error?.message ?? 'unknown error'}`,
    ));

  if (appError.statusCode >= 500) {
    logger.error('Request failed', {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      code: appError.code,
      message: appError.message,
      stack: error?.stack,
    });
  }

  const payload = {
    error: {
      code: appError.code,
      message: appError.message,
    },
    meta: {
      requestId: res.locals.requestId,
    },
  };
  if (appError.details !== undefined) {
    payload.error.details = appError.details;
  }

  res.status(appError.statusCode).json(payload);
}
