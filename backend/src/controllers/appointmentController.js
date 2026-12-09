import { pageMeta } from '../utils/sql.js';
import * as appointments from '../services/appointmentService.js';

export async function create(req, res) {
  const appt = await appointments.create(req.user, req.valid.body);
  res.status(201).json({ success: true, message: `Booked. Your queue number is ${appt.queue_number}`, data: appt });
}

export async function list(req, res) {
  const q = req.valid.query;
  const { rows, total } = await appointments.list(req.user, q);
  res.json({ success: true, data: rows, meta: pageMeta(q.page, q.limit, total) });
}

export async function get(req, res) {
  res.json({ success: true, data: await appointments.getForUser(req.user, req.valid.params.id) });
}

export async function updateStatus(req, res) {
  const appt = await appointments.updateStatus(req.user, req.valid.params.id, req.valid.body.status);
  res.json({ success: true, message: `Appointment ${appt.status}`, data: appt });
}

export async function update(req, res) {
  const appt = await appointments.update(req.user, req.valid.params.id, req.valid.body);
  res.json({ success: true, message: 'Appointment updated', data: appt });
}

export async function remove(req, res) {
  await appointments.remove(req.user, req.valid.params.id);
  res.json({ success: true, message: 'Appointment removed' });
}

export async function queue(req, res) {
  res.json({ success: true, data: await appointments.queue(req.user, req.valid.query) });
}
