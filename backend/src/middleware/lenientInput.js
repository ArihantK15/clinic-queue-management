import { config } from '../config.js';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Lets the API be driven by URL alone (no JSON), e.g. in Postman:
 *   POST /user/create?name=Asha&email=a@b.com&password=Password1&role=doctor&specialization=ENT
 * - query-string values fill in whatever the body lacks (an explicit body value always wins)
 * - ?token=<jwt> is accepted when no Authorization header is sent
 * Validation still runs on the merged result, so every rule applies identically.
 */
export function lenientInput(req, res, next) {
  if (!config.lenientInput) return next();

  if (WRITE_METHODS.has(req.method)) {
    const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    req.body = { ...req.query, ...body };
  }
  if (req.query.token && !req.headers.authorization) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  next();
}
