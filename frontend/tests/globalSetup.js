// Starts the real backend (in-memory database, no Supabase) once for the whole UI test run.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = 4300;

export default async function setup() {
  const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backend');
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd,
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: String(PORT),
      DATABASE_URL: '', // never the cloud database
      PGLITE_DIR: 'memory',
      JWT_SECRET: 'ui-test-secret',
      ADMIN_EMAIL: 'admin@clinic.com',
      ADMIN_PASSWORD: 'Admin@123',
      CLINIC_TZ: Intl.DateTimeFormat().resolvedOptions().timeZone, // same "today" as the browser
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));

  const deadline = Date.now() + 40000;
  for (;;) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/health`);
      if (r.ok) break;
    } catch { /* not up yet */ }
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill();
      throw new Error(`Backend did not start:\n${log}`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  return () => child.kill();
}
