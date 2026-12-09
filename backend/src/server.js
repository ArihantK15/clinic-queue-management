import app from './app.js';
import { config } from './config.js';
import { initDb, closeDb } from './db.js';
import { ensureAdmin } from './services/userService.js';

await initDb();
const admin = await ensureAdmin(config.admin);

const server = app.listen(config.port, () => {
  console.log(`Clinic Queue API running on http://localhost:${config.port}  [${config.env}]`);
  console.log(`Database: ${config.databaseUrl ? 'PostgreSQL (DATABASE_URL)' : `embedded PGlite (${config.pgliteDir})`}`);
  if (admin && !config.isProd) console.log(`Admin login: ${config.admin.email} / ${config.admin.password}`);
});

const shutdown = () => server.close(async () => { await closeDb(); process.exit(0); });
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
