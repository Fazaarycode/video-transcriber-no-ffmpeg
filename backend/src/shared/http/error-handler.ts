import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppError, NotFoundError, PayloadTooLargeError, ValidationError } from '../errors.js';
import type { Logger } from '../logger.js';

export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`));
};

/** Maps third-party errors (multer, zod) onto our AppError hierarchy. */
function normalize(error: unknown): AppError | undefined {
  if (error instanceof AppError) return error;
  if (error instanceof z.ZodError) {
    return new ValidationError('Request validation failed', z.flattenError(error));
  }
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') return new PayloadTooLargeError('File is too large');
    return new ValidationError(error.message);
  }
  // body-parser errors expose a numeric `status` and `expose` flag.
  if (error instanceof Error && 'status' in error && 'expose' in error) {
    const status = Number(error.status);
    const { message } = error;
    if (status === 413) return new PayloadTooLargeError(message);
    if (status >= 400 && status < 500) return new ValidationError(message);
  }
  return undefined;
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error, req, res, _next) => {
    const appError = normalize(error);
    if (!appError) {
      logger.error({ err: error, path: req.path }, 'Unhandled error');
    }
    const status = appError?.status ?? 500;
    const body: ErrorBody = {
      error: {
        code: appError?.code ?? 'INTERNAL_ERROR',
        message: appError?.message ?? 'Something went wrong',
        ...(appError?.details !== undefined ? { details: appError.details } : {}),
      },
    };
    res.status(status).json(body);
  };
}
