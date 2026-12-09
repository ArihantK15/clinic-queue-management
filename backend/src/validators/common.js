import { z } from 'zod';

// capped at the Postgres INTEGER maximum so huge ids give a 400, not a database error
export const idSchema = z.coerce.number().int().positive().max(2147483647);
export const idParam = z.object({ id: idSchema });

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** YYYY-MM-DD that is a real calendar date */
export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, 'Invalid calendar date');
