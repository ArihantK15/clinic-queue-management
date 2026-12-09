import { query } from '../db.js';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config.js';
import { buildSet, todayStr, addDaysStr } from '../utils/sql.js';
import * as users from './userService.js';

const SELECT = `
  SELECT a.id, a.patient_id, p.name AS patient_name, a.doctor_id, d.name AS doctor_name,
         d.specialization, to_char(a.appointment_date, 'YYYY-MM-DD') AS appointment_date,
         a.queue_number, a.status, a.reason, a.created_at, a.updated_at
  FROM appointments a
  JOIN users p ON p.id = a.patient_id
  JOIN users d ON d.id = a.doctor_id`;

export async function getById(id) {
  return (await query(`${SELECT} WHERE a.id=$1`, [id]))[0] || null;
}

const canAccess = (user, appt) =>
  user.role === 'admin' ||
  (user.role === 'patient' && appt.patient_id === user.id) ||
  (user.role === 'doctor' && appt.doctor_id === user.id);

/** Loads an appointment and enforces ownership. */
export async function getForUser(user, id) {
  const appt = await getById(id);
  if (!appt) throw new ApiError(404, 'Appointment not found');
  if (!canAccess(user, appt)) throw new ApiError(403, 'You do not have access to this appointment');
  return appt;
}

async function assertDoctor(doctorId) {
  const doctor = await users.findById(doctorId, 'doctor');
  if (!doctor || !doctor.is_active) throw new ApiError(404, 'Doctor not found');
  return doctor;
}

const nextQueueNumber = async (doctorId, date) =>
  (await query(
    'SELECT COALESCE(MAX(queue_number), 0) + 1 AS next FROM appointments WHERE doctor_id=$1 AND appointment_date=$2',
    [doctorId, date],
  ))[0].next;

const conflictText = (err) => String(err.constraint || '') + String(err.message || '');
const isQueueCollision = (err) => err.code === '23505' && conflictText(err).includes('uq_appointments_queue');

function translateConflict(err) {
  if (err.code !== '23505') return err;
  const text = conflictText(err);
  if (text.includes('uq_appointments_queue')) return new ApiError(409, 'That queue slot was just taken, please try again');
  if (text.includes('one_in_progress')) {
    return new ApiError(409, 'Another patient is already being served; complete or cancel that appointment first');
  }
  return new ApiError(409, 'An active appointment with this doctor on this date already exists');
}

/** Rejects dates in the past (clinic timezone) or beyond the booking horizon. */
function assertBookableDate(date) {
  const today = todayStr();
  if (date < today) throw new ApiError(400, 'Appointment date cannot be in the past');
  if (date > addDaysStr(today, config.maxBookingDaysAhead)) {
    throw new ApiError(400, `Appointments can only be booked up to ${config.maxBookingDaysAhead} days ahead`);
  }
}

export async function create(user, { doctor_id, appointment_date, reason, patient_id }) {
  let patientId = user.id;
  if (user.role === 'admin') {
    if (!patient_id) throw new ApiError(400, 'patient_id is required when an admin books an appointment');
    if (!(await users.findById(patient_id, 'patient'))) throw new ApiError(404, 'Patient not found');
    patientId = patient_id;
  }
  await assertDoctor(doctor_id);
  assertBookableDate(appointment_date);

  // Two patients booking at the same instant can compute the same next number; the unique index
  // rejects one of them, so we simply retry with a fresh number.
  for (let attempt = 1; ; attempt++) {
    try {
      const [row] = await query(
        `INSERT INTO appointments (patient_id, doctor_id, appointment_date, reason, queue_number)
         SELECT $1::int, $2::int, $3::date, $4::text, COALESCE(MAX(queue_number), 0) + 1
         FROM appointments WHERE doctor_id = $2::int AND appointment_date = $3::date
         RETURNING id`,
        [patientId, doctor_id, appointment_date, reason ?? null],
      );
      return getById(row.id);
    } catch (err) {
      if (isQueueCollision(err) && attempt < 5) continue;
      throw translateConflict(err);
    }
  }
}

export async function list(user, { status, date, doctor_id, patient_id, page, limit }) {
  const where = [];
  const params = [];
  const add = (sql, value) => {
    params.push(value);
    where.push(sql.replace('?', `$${params.length}`));
  };

  // role scoping comes first and cannot be overridden by filters
  if (user.role === 'patient') add('a.patient_id = ?', user.id);
  else if (user.role === 'doctor') add('a.doctor_id = ?', user.id);

  if (status) add('a.status = ?', status);
  if (date) add('a.appointment_date = ?::date', date);
  if (doctor_id && user.role !== 'doctor') add('a.doctor_id = ?', doctor_id);
  if (patient_id && user.role !== 'patient') add('a.patient_id = ?', patient_id);

  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [{ count }] = await query(`SELECT COUNT(*)::int AS count FROM appointments a ${w}`, params);
  const rows = await query(
    `${SELECT} ${w} ORDER BY a.appointment_date DESC, a.queue_number ASC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  return { rows, total: count };
}

export async function updateStatus(user, id, status) {
  const appt = await getForUser(user, id);

  if (user.role === 'patient' && status !== 'cancelled') {
    throw new ApiError(403, 'Patients can only cancel their own appointments');
  }
  if (['completed', 'cancelled'].includes(appt.status)) {
    throw new ApiError(409, `Appointment is already ${appt.status}`);
  }

  try {
    await query('UPDATE appointments SET status=$2, updated_at=NOW() WHERE id=$1', [id, status]);
  } catch (err) {
    throw translateConflict(err);
  }
  return getById(id);
}

/**
 * PUT: reschedule / change reason (/ force a status, admin only). Rescheduling gets a fresh queue number.
 * - admin: any appointment, any field
 * - patient (owner): only their own appointment, only while it is still 'booked', never the status
 */
export async function update(user, id, data) {
  const appt = await getById(id);
  if (!appt) throw new ApiError(404, 'Appointment not found');

  if (user.role === 'patient') {
    if (appt.patient_id !== user.id) throw new ApiError(403, 'You can only edit your own appointments');
    if (data.status !== undefined) throw new ApiError(403, 'Patients cannot change the status here; use cancel instead');
    if (appt.status !== 'booked') throw new ApiError(409, `A ${appt.status} appointment can no longer be edited`);
  }

  const doctorId = data.doctor_id ?? appt.doctor_id;
  const date = data.appointment_date ?? appt.appointment_date;
  const moved = doctorId !== appt.doctor_id || date !== appt.appointment_date;

  if (doctorId !== appt.doctor_id) await assertDoctor(doctorId);
  if (moved) assertBookableDate(date);

  const fields = {};
  if (data.reason !== undefined) fields.reason = data.reason;
  if (data.status !== undefined) fields.status = data.status;
  if (moved) {
    fields.doctor_id = doctorId;
    fields.appointment_date = date;
    fields.queue_number = await nextQueueNumber(doctorId, date);
  }
  fields.updated_at = new Date().toISOString();

  const { sql, params } = buildSet(fields, 2);
  try {
    await query(`UPDATE appointments SET ${sql} WHERE id=$1`, [id, ...params]);
  } catch (err) {
    throw translateConflict(err);
  }
  return getById(id);
}

/** Doctors may remove their own appointments; admins any. (Route guard excludes patients.) */
export async function remove(user, id) {
  await getForUser(user, id);
  await query('DELETE FROM appointments WHERE id=$1', [id]);
}

/** Live queue for one doctor on one day. Patients only see their own name. */
export async function queue(user, { doctor_id, date }) {
  const doctor = await assertDoctor(doctor_id);
  const day = date || todayStr();
  const rows = await query(
    `SELECT a.id, a.patient_id, p.name AS patient_name, a.queue_number, a.status
     FROM appointments a JOIN users p ON p.id = a.patient_id
     WHERE a.doctor_id=$1 AND a.appointment_date=$2::date AND a.status <> 'cancelled'
     ORDER BY a.queue_number`,
    [doctor_id, day],
  );

  const entries = rows.map((r) => {
    const mine = user.role !== 'patient' || r.patient_id === user.id;
    return {
      queue_number: r.queue_number,
      status: r.status,
      is_mine: user.role === 'patient' ? r.patient_id === user.id : undefined,
      ...(mine ? { appointment_id: r.id, patient_id: r.patient_id, patient_name: r.patient_name } : { patient_name: null }),
    };
  });

  const serving = rows.find((r) => r.status === 'in_progress');
  return {
    doctor: { id: doctor.id, name: doctor.name, specialization: doctor.specialization },
    date: day,
    now_serving: serving ? serving.queue_number : null,
    waiting: rows.filter((r) => r.status === 'booked').length,
    entries,
  };
}

export async function stats() {
  const [byRole, byStatus, today, total] = await Promise.all([
    query('SELECT role, COUNT(*)::int AS count FROM users GROUP BY role'),
    query('SELECT status, COUNT(*)::int AS count FROM appointments GROUP BY status'),
    query('SELECT COUNT(*)::int AS count FROM appointments WHERE appointment_date=$1::date', [todayStr()]),
    query('SELECT COUNT(*)::int AS count FROM appointments'),
  ]);
  const toMap = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], r.count]));
  return {
    users: { patient: 0, doctor: 0, admin: 0, ...toMap(byRole, 'role') },
    appointments: {
      total: total[0].count,
      today: today[0].count,
      by_status: { booked: 0, in_progress: 0, completed: 0, cancelled: 0, ...toMap(byStatus, 'status') },
    },
  };
}
