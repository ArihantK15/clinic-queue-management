import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

if (isProd && !env.JWT_SECRET) {
  throw new Error('JWT_SECRET must be set in production');
}

export const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  isTest: env.NODE_ENV === 'test',
  port: Number(env.PORT) || 4000,
  // Set DATABASE_URL (Supabase connection string) to use hosted Postgres.
  // When empty, an embedded Postgres (PGlite) is used: set PGLITE_DIR=memory for ephemeral.
  databaseUrl: env.DATABASE_URL || '',
  pgliteDir: env.PGLITE_DIR || '.data/pglite',
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '1d',
  corsOrigin: env.CORS_ORIGIN || '*',
  // Demo-friendly input: values may come from the query string / form bodies, and ?token= works.
  // On by default outside production (credentials in URLs are not best practice); set LENIENT_INPUT=true to force on.
  lenientInput: env.LENIENT_INPUT ? env.LENIENT_INPUT === 'true' : !isProd,
  // timezone used to decide what "today" / "past" means for bookings
  clinicTz: env.CLINIC_TZ || 'Asia/Kolkata',
  maxBookingDaysAhead: Number(env.MAX_BOOKING_DAYS_AHEAD) || 90,
  rateLimitMax: Number(env.RATE_LIMIT_MAX) || 100,
  admin: {
    name: env.ADMIN_NAME || 'System Admin',
    email: (env.ADMIN_EMAIL || 'admin@clinic.com').toLowerCase(),
    // In production the admin is only auto-created when ADMIN_PASSWORD is provided.
    password: env.ADMIN_PASSWORD || (isProd ? '' : 'Admin@123'),
  },
};
