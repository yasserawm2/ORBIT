import type { ErrorRequestHandler, NextFunction, Request, Response } from 'express';
import { sanitizeClientError, scrubSecret } from './security.ts';

/**
 * Handles malformed JSON bodies (400) and oversized payloads (413) with clean,
 * non-leaking JSON responses instead of Express HTML stack traces.
 */
export const jsonParseErrorHandler: ErrorRequestHandler = (
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  if (!err || typeof err !== 'object') {
    next(err);
    return;
  }
  const e = err as { type?: string; status?: number; statusCode?: number };
  if (e.type === 'entity.too.large' || e.status === 413 || e.statusCode === 413) {
    res.status(413).json({
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload is too large.',
    });
    return;
  }
  if (e.type === 'entity.parse.failed' || (err instanceof SyntaxError && (e.status === 400 || e.statusCode === 400))) {
    res.status(400).json({
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body.',
    });
    return;
  }
  if (req.path.startsWith('/api/')) {
    apiErrorHandler(err, req, res, next);
    return;
  }
  next(err);
};

/**
 * Final catch-all API error handler ensuring secrets, internal file paths,
 * and stack traces are never exposed in responses.
 */
export const apiErrorHandler: ErrorRequestHandler = (
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.warn(
    `[ORBIT API Error] method=${req.method} path=${req.path} msg="${scrubSecret(
      err instanceof Error ? err.message : String(err)
    ).slice(0, 220)}"`
  );
  if (res.headersSent) {
    res.end();
    return;
  }
  const statusProp =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;
  const status = statusProp >= 400 && statusProp < 600 ? statusProp : 500;
  res.status(status).json({
    code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR',
    message:
      status >= 500
        ? 'An internal server error occurred. Please try again.'
        : sanitizeClientError(err instanceof Error ? err.message : '', 'Invalid request.'),
  });
};
