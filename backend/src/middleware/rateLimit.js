import rateLimit from 'express-rate-limit';
import { config } from '../config.js';

/** Brute-force protection for register/login. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.rateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  message: { success: false, message: 'Too many attempts, please try again later' },
});
