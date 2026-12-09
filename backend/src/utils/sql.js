import { config } from '../config.js';

/** Builds "col1=$1, col2=$2" from an object whose keys come from validated/whitelisted fields. */
export function buildSet(fields, startIndex = 1) {
  const keys = Object.keys(fields);
  return {
    sql: keys.map((k, i) => `${k}=$${i + startIndex}`).join(', '),
    params: keys.map((k) => fields[k]),
  };
}

export const pageMeta = (page, limit, total) => ({
  page,
  limit,
  total,
  pages: Math.max(1, Math.ceil(total / limit)),
});

/** "Today" as YYYY-MM-DD in the clinic's timezone (CLINIC_TZ), not the server's. */
export const todayStr = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: config.clinicTz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export const addDaysStr = (dateStr, days) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
