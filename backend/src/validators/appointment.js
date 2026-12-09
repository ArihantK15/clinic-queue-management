import { z } from 'zod';
import { dateString, paginationQuery, idSchema } from './common.js';

const id = idSchema;
const reason = z.string().trim().min(3, 'Reason must be at least 3 characters').max(500);
const nonEmpty = (o) => Object.keys(o).length > 0;

export const createAppointmentSchema = z.object({
  doctor_id: id,
  appointment_date: dateString,
  reason: reason.optional(),
  // only used when an admin books on behalf of a patient
  patient_id: id.optional(),
});

/** Status changes through PATCH /:id/status (booked is not a target; use admin PUT to reopen) */
export const updateStatusSchema = z.object({
  status: z.enum(['in_progress', 'completed', 'cancelled']),
});

export const updateAppointmentSchema = z
  .object({
    doctor_id: id.optional(),
    appointment_date: dateString.optional(),
    reason: reason.nullable().optional(),
    status: z.enum(['booked', 'in_progress', 'completed', 'cancelled']).optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

export const listAppointmentsQuery = paginationQuery.extend({
  status: z.enum(['booked', 'in_progress', 'completed', 'cancelled']).optional(),
  date: dateString.optional(),
  doctor_id: id.optional(),
  patient_id: id.optional(),
});

export const queueQuery = z.object({
  doctor_id: id,
  date: dateString.optional(),
});
