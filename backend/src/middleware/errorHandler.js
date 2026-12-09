import { config } from '../config.js';
import { ApiError } from '../utils/ApiError.js';

export const notFound = (req, res, next) =>
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  let status = err.status || 500;
  let message = err.message;

  if (err.name === 'MulterError') {
    status = 400;
    message = 'File uploads are not supported; send text fields only';
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    message = 'Malformed JSON body';
  } else if (err.code === '23505') {
    status = 409;
    message = 'A record with these details already exists';
  } else if (err.code === '23503') {
    status = 409;
    message = 'Operation conflicts with related records';
  } else if (err.code === '22P02' || err.code === '22007' || err.code === '22008') {
    status = 400;
    message = 'Invalid value supplied';
  }

  if (status >= 500) {
    if (!config.isTest) console.error(err);
    if (config.isProd) message = 'Internal server error';
  }

  res.status(status).json({
    success: false,
    message,
    ...(err.errors ? { errors: err.errors } : {}),
  });
}
