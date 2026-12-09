import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.PGLITE_DIR = 'memory';
process.env.DATABASE_URL = '';
process.env.CLINIC_TZ = 'UTC';

const { default: app } = await import('../src/app.js');
const { config } = await import('../src/config.js');
const { initDb, closeDb } = await import('../src/db.js');
const { ensureAdmin } = await import('../src/services/userService.js');

let server;
let base;
const t = {}; // shared state across ordered tests

const call = async (method, path, { token, body } = {}) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};

const day = (offset = 1) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const strong = 'Password1';

before(async () => {
  await initDb();
  await ensureAdmin(config.admin);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  server.close();
  await closeDb();
});

test('health + 404', async () => {
  assert.equal((await call('GET', '/health')).status, 200);
  assert.equal((await call('GET', '/nope')).status, 404);
});

test('auth: register validation and security', async () => {
  const bad = await call('POST', '/api/auth/register', { body: { name: 'A', email: 'x', password: '123' } });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.errors.length >= 3);

  const adminTry = await call('POST', '/api/auth/register', { body: { name: 'Evil', email: 'evil@x.com', password: strong, role: 'admin' } });
  assert.equal(adminTry.status, 400, 'cannot self-register as admin');

  const noSpec = await call('POST', '/api/auth/register', { body: { name: 'Doc', email: 'doc0@x.com', password: strong, role: 'doctor' } });
  assert.equal(noSpec.status, 400, 'doctor needs specialization');

  const p = await call('POST', '/api/auth/register', { body: { name: 'Pat One', email: 'Pat1@Mail.com', password: strong } });
  assert.equal(p.status, 201);
  assert.equal(p.body.data.user.role, 'patient');
  assert.equal(p.body.data.user.email, 'pat1@mail.com');
  assert.equal(p.body.data.user.password_hash, undefined);
  t.p1 = p.body.data;

  assert.equal((await call('POST', '/api/auth/register', { body: { name: 'Pat One', email: 'pat1@mail.com', password: strong } })).status, 409);

  t.p2 = (await call('POST', '/api/auth/register', { body: { name: 'Pat Two', email: 'pat2@mail.com', password: strong } })).body.data;
  const d = await call('POST', '/api/auth/register', { body: { name: 'Dr One', email: 'doc1@mail.com', password: strong, role: 'doctor', specialization: 'ENT' } });
  assert.equal(d.status, 201);
  t.d1 = d.body.data;
  t.d2 = (await call('POST', '/api/auth/register', { body: { name: 'Dr Two', email: 'doc2@mail.com', password: strong, role: 'doctor', specialization: 'Dental' } })).body.data;
});

test('auth: login, me, token checks', async () => {
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'pat1@mail.com', password: 'wrongpass1' } })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'ghost@mail.com', password: 'wrongpass1' } })).status, 401);
  const a = await call('POST', '/api/auth/login', { body: { email: config.admin.email, password: config.admin.password } });
  assert.equal(a.status, 200);
  t.admin = a.body.data;
  const me = await call('GET', '/api/auth/me', { token: t.p1.token });
  assert.equal(me.body.data.email, 'pat1@mail.com');
  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('GET', '/api/auth/me', { token: 'garbage' })).status, 401);
});

test('patient: browse doctors but not other resources', async () => {
  const docs = await call('GET', '/api/doctors', { token: t.p1.token });
  assert.equal(docs.status, 200);
  assert.equal(docs.body.data.length, 2);
  assert.equal((await call('GET', '/api/patients', { token: t.p1.token })).status, 403);
  assert.equal((await call('GET', '/api/users', { token: t.p1.token })).status, 403);
  assert.equal((await call('POST', '/api/doctors', { token: t.p1.token, body: {} })).status, 403);
  assert.equal((await call('GET', '/api/admin/stats', { token: t.p1.token })).status, 403);
});

test('patient: booking, queue numbers and rules', async () => {
  const body = { doctor_id: t.d1.user.id, appointment_date: day(1), reason: 'Ear pain' };
  const a1 = await call('POST', '/api/appointments', { token: t.p1.token, body });
  assert.equal(a1.status, 201);
  assert.equal(a1.body.data.queue_number, 1);
  assert.equal(a1.body.data.status, 'booked');
  t.a1 = a1.body.data;

  const a2 = await call('POST', '/api/appointments', { token: t.p2.token, body });
  assert.equal(a2.body.data.queue_number, 2);
  t.a2 = a2.body.data;

  assert.equal((await call('POST', '/api/appointments', { token: t.p1.token, body })).status, 409, 'double booking blocked');
  assert.equal((await call('POST', '/api/appointments', { token: t.p1.token, body: { ...body, appointment_date: day(-1) } })).status, 400, 'past date');
  assert.equal((await call('POST', '/api/appointments', { token: t.p1.token, body: { ...body, doctor_id: 99999 } })).status, 404, 'unknown doctor');
  assert.equal((await call('POST', '/api/appointments', { token: t.p1.token, body: { ...body, doctor_id: t.p2.user.id } })).status, 404, 'a patient is not a doctor');
  assert.equal((await call('POST', '/api/appointments', { token: t.p1.token, body: { doctor_id: 'x', appointment_date: '2025-13-45' } })).status, 400);
  assert.equal((await call('POST', '/api/appointments', { token: t.d1.token, body })).status, 403, 'doctors do not book');
});

test('visibility is scoped by role', async () => {
  const mine = await call('GET', '/api/appointments', { token: t.p1.token });
  assert.equal(mine.body.data.length, 1);
  assert.equal(mine.body.data[0].patient_id, t.p1.user.id);

  const doc = await call('GET', '/api/appointments', { token: t.d1.token });
  assert.equal(doc.body.data.length, 2);
  const other = await call('GET', '/api/appointments', { token: t.d2.token });
  assert.equal(other.body.data.length, 0);

  assert.equal((await call('GET', `/api/appointments/${t.a2.id}`, { token: t.p1.token })).status, 403, "cannot read another patient's appointment");
  assert.equal((await call('GET', `/api/appointments/${t.a1.id}`, { token: t.p1.token })).status, 200);
  assert.equal((await call('GET', `/api/appointments/${t.a1.id}`, { token: t.d2.token })).status, 403);
  assert.equal((await call('GET', '/api/appointments/424242', { token: t.admin.token })).status, 404);
});

test('queue view hides other patients names', async () => {
  const q = await call('GET', `/api/appointments/queue?doctor_id=${t.d1.user.id}&date=${day(1)}`, { token: t.p2.token });
  assert.equal(q.status, 200);
  assert.equal(q.body.data.entries.length, 2);
  assert.equal(q.body.data.waiting, 2);
  const [first, second] = q.body.data.entries;
  assert.equal(first.patient_name, null);
  assert.equal(second.patient_name, 'Pat Two');
  assert.equal(second.is_mine, true);
  assert.equal((await call('GET', '/api/appointments/queue', { token: t.p2.token })).status, 400);
});

test('patient can cancel own, cannot delete or complete', async () => {
  assert.equal((await call('DELETE', `/api/appointments/${t.a1.id}`, { token: t.p1.token })).status, 403);
  assert.equal((await call('PATCH', `/api/appointments/${t.a1.id}/status`, { token: t.p1.token, body: { status: 'completed' } })).status, 403);
  assert.equal((await call('PATCH', `/api/appointments/${t.a1.id}/status`, { token: t.p2.token, body: { status: 'cancelled' } })).status, 403, "not their appointment");
  const c = await call('PATCH', `/api/appointments/${t.a1.id}/status`, { token: t.p1.token, body: { status: 'cancelled' } });
  assert.equal(c.status, 200);
  assert.equal(c.body.data.status, 'cancelled');
  assert.equal((await call('PATCH', `/api/appointments/${t.a1.id}/status`, { token: t.p1.token, body: { status: 'cancelled' } })).status, 409, 'already cancelled');
});

test('doctor: manage queue, delete own appointments, but not people', async () => {
  const s = await call('PATCH', `/api/appointments/${t.a2.id}/status`, { token: t.d1.token, body: { status: 'in_progress' } });
  assert.equal(s.body.data.status, 'in_progress');
  const q = await call('GET', `/api/appointments/queue?doctor_id=${t.d1.user.id}&date=${day(1)}`, { token: t.d1.token });
  assert.equal(q.body.data.now_serving, 2);

  assert.equal((await call('PATCH', `/api/appointments/${t.a2.id}/status`, { token: t.d2.token, body: { status: 'completed' } })).status, 403, 'other doctor');
  assert.equal((await call('DELETE', `/api/appointments/${t.a2.id}`, { token: t.d2.token })).status, 403, 'other doctor');
  assert.equal((await call('DELETE', `/api/appointments/${t.a2.id}`, { token: t.d1.token })).status, 200);
  assert.equal((await call('GET', `/api/appointments/${t.a2.id}`, { token: t.admin.token })).status, 404);

  const pats = await call('GET', '/api/patients', { token: t.d1.token });
  assert.equal(pats.status, 200, 'doctor can view patients');
  assert.equal((await call('DELETE', `/api/patients/${t.p1.user.id}`, { token: t.d1.token })).status, 403);
  assert.equal((await call('PUT', `/api/patients/${t.p1.user.id}`, { token: t.d1.token, body: { name: 'Hacked' } })).status, 403);
  assert.equal((await call('POST', '/api/doctors', { token: t.d1.token, body: {} })).status, 403);
  assert.equal((await call('DELETE', `/api/doctors/${t.d2.user.id}`, { token: t.d1.token })).status, 403);
});

test('admin: full control of users and appointments', async () => {
  const tok = t.admin.token;
  const stats = await call('GET', '/api/admin/stats', { token: tok });
  assert.equal(stats.status, 200);
  assert.equal(stats.body.data.users.doctor, 2);

  const created = await call('POST', '/api/doctors', { token: tok, body: { name: 'Dr Three', email: 'doc3@mail.com', password: strong, specialization: 'Eye' } });
  assert.equal(created.status, 201);
  assert.equal(created.body.data.role, 'doctor');
  assert.equal((await call('POST', '/api/doctors', { token: tok, body: { name: 'Dr X', email: 'docx@mail.com', password: strong } })).status, 400);

  const upd = await call('PUT', `/api/patients/${t.p1.user.id}`, { token: tok, body: { name: 'Pat One Updated', phone: '9876543210' } });
  assert.equal(upd.body.data.name, 'Pat One Updated');
  assert.equal((await call('PUT', `/api/patients/${t.d1.user.id}`, { token: tok, body: { name: 'wrong route' } })).status, 404, 'role-pinned route');
  assert.equal((await call('PUT', `/api/patients/${t.p1.user.id}`, { token: tok, body: {} })).status, 400, 'empty update');
  assert.equal((await call('PUT', `/api/patients/${t.p1.user.id}`, { token: tok, body: { email: 'pat2@mail.com' } })).status, 409, 'email taken');

  const list = await call('GET', '/api/users?role=patient&search=pat&limit=1', { token: tok });
  assert.equal(list.body.meta.total, 2);
  assert.equal(list.body.data.length, 1);

  // book on behalf of a patient, then reschedule
  const booked = await call('POST', '/api/appointments', { token: tok, body: { patient_id: t.p1.user.id, doctor_id: t.d2.user.id, appointment_date: day(2) } });
  assert.equal(booked.status, 201);
  const moved = await call('PUT', `/api/appointments/${booked.body.data.id}`, { token: tok, body: { appointment_date: day(3), reason: 'Rescheduled visit' } });
  assert.equal(moved.body.data.appointment_date, day(3));
  assert.equal(moved.body.data.queue_number, 1);
  assert.equal((await call('GET', '/api/appointments', { token: tok })).body.meta.total, 2);

  // deactivated user loses access immediately
  await call('PUT', `/api/users/${t.p2.user.id}`, { token: tok, body: { is_active: false } });
  assert.equal((await call('GET', '/api/auth/me', { token: t.p2.token })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'pat2@mail.com', password: strong } })).status, 403);

  // deleting a patient removes their appointments; admin cannot delete self
  assert.equal((await call('DELETE', `/api/patients/${t.p1.user.id}`, { token: tok })).status, 200);
  assert.equal((await call('GET', `/api/patients/${t.p1.user.id}`, { token: tok })).status, 404);
  assert.equal((await call('GET', '/api/appointments', { token: tok })).body.meta.total, 0);
  assert.equal((await call('DELETE', `/api/users/${t.admin.user.id}`, { token: tok })).status, 400);
  assert.equal((await call('DELETE', `/api/doctors/${t.d2.user.id}`, { token: tok })).status, 200);
});

test('profile + password change', async () => {
  const up = await call('PUT', '/api/auth/me', { token: t.d1.token, body: { specialization: 'Neurology' } });
  assert.equal(up.body.data.specialization, 'Neurology');
  assert.equal((await call('PUT', '/api/auth/me', { token: t.admin.token, body: { specialization: 'x1' } })).status, 400);
  assert.equal((await call('PUT', '/api/auth/me/password', { token: t.d1.token, body: { currentPassword: 'bad', newPassword: 'Newpass123' } })).status, 400);
  assert.equal((await call('PUT', '/api/auth/me/password', { token: t.d1.token, body: { currentPassword: strong, newPassword: 'Newpass123' } })).status, 200);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'doc1@mail.com', password: 'Newpass123' } })).status, 200);
});

test('malformed JSON returns 400', async () => {
  const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(res.status, 400);
});
