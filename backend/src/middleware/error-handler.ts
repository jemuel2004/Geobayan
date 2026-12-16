import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { HttpError } from '../utils/http-error.js';

interface PgLikeError {
  code: string;
  detail?: string;
}

function isPgError(err: unknown): err is PgLikeError {
  return typeof err === 'object' && err !== null && typeof (err as PgLikeError).code === 'string'
    && /^[0-9A-Z]{5}$/.test((err as PgLikeError).code);
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.baseUrl}${req.path}` });
}

// Express recognises error handlers by their four parameters.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    res.status(status).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded file is too large' : err.message });
    return;
  }

  const bodyErr = err as { type?: string; status?: number };
  if (bodyErr?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON body' });
    return;
  }
  if (bodyErr?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Request body is too large' });
    return;
  }

  if (isPgError(err)) {
    switch (err.code) {
      case '23505':
        res.status(409).json({ error: 'A record with the same unique value already exists', details: err.detail });
        return;
      case '23503':
        res.status(409).json({ error: 'The referenced record does not exist or is still in use', details: err.detail });
        return;
      case '23514':
      case '22P02':
      case '22003':
      case '22023':
        res.status(400).json({ error: 'Invalid input value', details: err.detail });
        return;
      default:
        break;
    }
  }

  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' });
}
