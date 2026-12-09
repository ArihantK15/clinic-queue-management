import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { ApiError } from '../utils/ApiError.js';
import * as users from '../services/userService.js';

/** Verifies the Bearer token and loads the fresh user (so deleted/deactivated users lose access immediately). */
export async function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'Authentication required');

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw new ApiError(401, 'Invalid or expired token');
  }

  const user = await users.findById(payload.sub);
  if (!user || !user.is_active) throw new ApiError(401, 'Account not found or deactivated');
  req.user = user;
  next();
}

/** Role guard: authorize('admin', 'doctor') */
export const authorize = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return next(new ApiError(403, `Access denied: requires role ${roles.join(' or ')}`));
  }
  next();
};
