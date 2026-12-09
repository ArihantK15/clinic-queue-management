import { ApiError } from '../utils/ApiError.js';

/**
 * validate({ params, query, body }) with zod schemas.
 * Parsed (coerced/trimmed/defaulted) values are placed on req.valid.{params,query,body}.
 */
export const validate = (schemas) => (req, res, next) => {
  req.valid = {};
  const errors = [];

  for (const part of ['params', 'query', 'body']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part] ?? {});
    if (result.success) {
      req.valid[part] = result.data;
    } else {
      for (const issue of result.error.issues) {
        errors.push({ location: part, field: issue.path.join('.'), message: issue.message });
      }
    }
  }

  if (errors.length) return next(new ApiError(400, 'Validation failed', errors));
  next();
};
