/**
 * 404 handler for unknown routes + the central error handler.
 * Register both LAST in app.js.
 */
import { isProduction } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { sendError } from '../utils/response.js';

export function notFound(req, _res, next) {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  // Malformed JSON body sent by the client
  if (err.type === 'entity.parse.failed') {
    return sendError(res, { status: 400, message: 'The request body is not valid JSON.' });
  }
  // Body over the size limit (express.json limit)
  if (err.type === 'entity.too.large') {
    return sendError(res, { status: 413, message: 'The request is too large.' });
  }
  // A duplicate the database refused (e.g. two requests saving the same thing at once)
  if (err.code === 'ER_DUP_ENTRY') {
    return sendError(res, { status: 409, message: 'This was already saved. Refresh the page to see the latest.' });
  }

  // A value the database cannot hold (too long, not a number, out of range): the caller's mistake, not ours
  const unfit = ['ER_DATA_TOO_LONG', 'ER_WARN_DATA_OUT_OF_RANGE', 'ER_TRUNCATED_WRONG_VALUE', 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD', 'WARN_DATA_TRUNCATED'].includes(err.code)
    || (err.code === 'ER_BAD_FIELD_ERROR' && /'(NaN|-?Infinity)'/.test(err.sqlMessage || ''));
  if (unfit) {
    console.error('[bad input]', err.code, err.sqlMessage);
    return sendError(res, { status: 400, message: 'One of the values is not valid, or is too long.' });
  }

  if (err instanceof AppError) {
    return sendError(res, { status: err.statusCode, message: err.message, data: err.details });
  }

  // Unexpected error: log the details on the server. They are shown to the client only when
  // NODE_ENV=development is set explicitly (an unset NODE_ENV no longer leaks database messages).
  console.error('[error]', err);
  const showDetails = !isProduction && process.env.NODE_ENV === 'development';
  return sendError(res, {
    status: 500,
    message: showDetails ? err.message || 'Something went wrong.' : 'Something went wrong. Try again.',
  });
}
