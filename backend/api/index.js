// Vercel serverless entry: boots the DB once per warm instance, then hands requests to the Express app.
import app from '../src/app.js';
import { config } from '../src/config.js';
import { initDb } from '../src/db.js';
import { ensureAdmin } from '../src/services/userService.js';

let ready;
export default async function handler(req, res) {
  ready ??= initDb().then(() => ensureAdmin(config.admin)).catch((e) => { ready = undefined; throw e; });
  try { await ready; } catch (e) {
    console.error('startup failed', e.message);
    return res.status(500).json({ success: false, message: 'Server failed to start' });
  }
  return app(req, res);
}
