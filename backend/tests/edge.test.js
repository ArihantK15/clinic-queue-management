// Edge cases, abuse attempts and consistency rules. Complements api.test.js (happy paths + role matrix).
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
const { default: jwt } = await import('jsonwebtoken');

let server;
let base;
let admin;
let seq = 0;
const strong = 'Password1';

const call = async (method, path, { token, body, raw, headers } = {}) => {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not json */ }
  return { status: res.status, body: json, text };
};

const day = (offset) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

const register = async (role = 'patient', extra = {}) => {
  const n = ++seq;
  const r = await call('POST', '/api/auth/register', {
    body: { name: `${role} ${n}`, email: `${role}${n}@edge.com`, password: strong, role, ...(role === 'doctor' ? { specialization: 'GP' } : {}), ...extra },
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return { ...r.body.data, email: `${role}${n}@edge.com` };
};

const book = (who, doctor, date, extra = {}) =>
  call('POST', '/api/appointments', { token: who.token, body: { doctor_id: doctor.user.id, appointment_date: date, ...extra } });

before(async () => {
  await initDb();
  await ensureAdmin(config.admin);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  admin = (await call('POST', '/api/auth/login', { body: { email: config.admin.email, password: config.admin.password } })).body.data;
});
after(async () => {
  server.close();
  await closeDb();
});

// ---------------------------------------------------------------- input hardening
test('ids: non-numeric, zero, negative, float and integer-overflow are all 400 (never 500)', async () => {
  for (const id of ['abc', '0', '-1', '1.5', '99999999999', '2147483648', '0x10x', 'null']) {
    for (const path of [`/api/doctors/${id}`, `/api/patients/${id}`, `/api/users/${id}`, `/api/appointments/${id}`]) {
      const r = await call('GET', path, { token: admin.token });
      assert.equal(r.status, 400, `${path} -> ${r.status}`);
    }
  }
  assert.equal((await call('GET', '/api/doctors/2147483647', { token: admin.token })).status, 404, 'max int is valid, just absent');
});

test('pagination and filter bounds', async () => {
  for (const q of ['page=0', 'page=-1', 'page=abc', 'limit=0', 'limit=101', 'limit=1.5', 'status=nope', 'status=booked&status=completed', 'date=2025-02-30', 'date=tomorrow', 'doctor_id=abc']) {
    assert.equal((await call('GET', `/api/appointments?${q}`, { token: admin.token })).status, 400, q);
  }
  assert.equal((await call('GET', '/api/users?role=superuser', { token: admin.token })).status, 400);
  const ok = await call('GET', '/api/users?limit=100&page=999', { token: admin.token });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.data, []);
});

test('body shape: array, null, empty, wrong content-type, bad JSON, oversized', async () => {
  for (const raw of ['[]', '"str"', '123']) {
    assert.equal((await call('POST', '/api/auth/login', { raw })).status, 400, raw);
  }
  assert.equal((await call('POST', '/api/auth/login', { raw: 'null' })).status, 400);
  assert.equal((await call('POST', '/api/auth/login', { raw: '{}' })).status, 400);
  assert.equal((await call('POST', '/api/auth/login', {})).status, 400, 'no body at all');
  const plain = await call('POST', '/api/auth/login', { raw: '{"email":"a@b.com","password":"x"}', headers: { 'Content-Type': 'text/plain' } });
  assert.equal(plain.status, 400, 'non-JSON content type is a clean 400, not a crash');
  const huge = await call('POST', '/api/auth/register', { raw: JSON.stringify({ name: 'x'.repeat(200_000) }) });
  assert.equal(huge.status, 413);
});

test('field limits and normalisation', async () => {
  const base = { name: 'Valid Name', email: 'limits@edge.com', password: strong };
  const bad = [
    { ...base, name: 'x'.repeat(101) },
    { ...base, name: '   ' },
    { ...base, password: 'a'.repeat(73) + '1' },
    { ...base, password: '12345678' },
    { ...base, password: 'abcdefgh' },
    { ...base, email: 'a'.repeat(250) + '@x.com' },
    { ...base, phone: 'call-me' },
    { ...base, dob: '2999-01-01' },
    { ...base, dob: '1990-02-30' },
    { ...base, gender: 'robot' },
    { ...base, name: 123 },
    { ...base, email: ['a@b.com'] },
  ];
  for (const b of bad) assert.equal((await call('POST', '/api/auth/register', { body: b })).status, 400, JSON.stringify(b).slice(0, 80));

  const ok = await call('POST', '/api/auth/register', { body: { name: '  Zoë 王  ', email: '  MiXeD@Edge.COM ', password: strong, id: 1, is_active: false, password_hash: 'x' } });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.user.name, 'Zoë 王', 'trimmed, unicode kept');
  assert.equal(ok.body.data.user.email, 'mixed@edge.com');
  assert.equal(ok.body.data.user.is_active, true, 'is_active in body ignored');
  assert.notEqual(ok.body.data.user.id, 1);

  const login = await call('POST', '/api/auth/login', { body: { email: 'MIXED@edge.com', password: strong } });
  assert.equal(login.status, 200, 'login email is case-insensitive');
  assert.equal((await call('POST', '/api/auth/register', { body: { name: 'Dup', email: 'MIXED@EDGE.COM', password: strong } })).status, 409, 'duplicate differing only by case');
});

test('SQL injection strings are inert', async () => {
  const evil = encodeURIComponent("'; DROP TABLE users; --");
  const r = await call('GET', `/api/users?search=${evil}`, { token: admin.token });
  assert.equal(r.status, 200);
  assert.equal(r.body.meta.total, 0);
  const l = await call('POST', '/api/auth/login', { body: { email: "x@y.com' OR '1'='1", password: "' OR 1=1 --" } });
  assert.equal(l.status, 400, 'not even a valid email');
  const l2 = await call('POST', '/api/auth/login', { body: { email: 'a@b.com', password: "' OR 1=1 --" } });
  assert.equal(l2.status, 401);
  assert.equal((await call('GET', '/api/users', { token: admin.token })).status, 200, 'users table still there');
});

// ---------------------------------------------------------------- authentication
test('token attacks: expired, wrong secret, alg=none, tampered, deleted user, wrong scheme', async () => {
  const u = await register('patient');
  const id = u.user.id;
  const expired = jwt.sign({ sub: id, role: 'patient' }, config.jwtSecret, { expiresIn: -10 });
  const forged = jwt.sign({ sub: id, role: 'patient' }, 'not-the-secret');
  const adminForged = jwt.sign({ sub: id, role: 'admin' }, 'not-the-secret');
  const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id, role: 'admin' })).toString('base64url')}.`;
  const tampered = u.token.slice(0, -3) + (u.token.endsWith('aaa') ? 'bbb' : 'aaa');
  for (const token of [expired, forged, adminForged, none, tampered, '', 'a.b.c']) {
    assert.equal((await call('GET', '/api/auth/me', { token: token || undefined })).status, 401, token.slice(0, 20));
  }
  assert.equal((await call('GET', '/api/auth/me', { headers: { Authorization: `Basic ${u.token}` } })).status, 401, 'wrong scheme');
  assert.equal((await call('GET', '/api/auth/me', { headers: { Authorization: u.token } })).status, 401, 'no scheme');

  // role claim inside a valid token is ignored: DB role is authoritative
  const lie = jwt.sign({ sub: id, role: 'admin' }, config.jwtSecret);
  assert.equal((await call('GET', '/api/admin/stats', { token: lie })).status, 403, 'patient with forged role claim is still a patient');

  // deleted user's token dies immediately
  assert.equal((await call('DELETE', `/api/patients/${id}`, { token: admin.token })).status, 200);
  assert.equal((await call('GET', '/api/auth/me', { token: u.token })).status, 401);
});

test('privilege escalation through profile / register is impossible', async () => {
  const p = await register('patient');
  assert.equal((await call('PUT', '/api/auth/me', { token: p.token, body: { role: 'admin' } })).status, 400, 'only unknown fields -> empty update');
  const mixed = await call('PUT', '/api/auth/me', { token: p.token, body: { name: 'New Name', role: 'admin', is_active: false, email: 'hijack@x.com' } });
  assert.equal(mixed.status, 200);
  assert.equal(mixed.body.data.role, 'patient');
  assert.equal(mixed.body.data.is_active, true);
  assert.equal(mixed.body.data.email, p.email);
  assert.equal(mixed.body.data.name, 'New Name');
  assert.equal((await call('PUT', '/api/auth/me', { token: p.token, body: { dob: '2999-01-01' } })).status, 400);
  const cleared = await call('PUT', '/api/auth/me', { token: p.token, body: { phone: '9876543210' } });
  assert.equal(cleared.body.data.phone, '9876543210');
  assert.equal((await call('PUT', '/api/auth/me', { token: p.token, body: { phone: null } })).body.data.phone, null);
  assert.equal((await call('PUT', '/api/auth/me/password', { token: p.token, body: { currentPassword: strong, newPassword: 'short' } })).status, 400);
});

// ---------------------------------------------------------------- booking rules
test('booking date rules: today ok, past no, horizon enforced', async () => {
  const d = await register('doctor');
  const p = await register('patient');
  const today = await book(p, d, day(0));
  assert.equal(today.status, 201, 'today is bookable');
  assert.equal((await book(p, d, day(-1))).status, 400);
  const p2 = await register('patient');
  assert.equal((await book(p2, d, day(config.maxBookingDaysAhead))).status, 201, 'last allowed day');
  assert.equal((await book(p2, d, day(config.maxBookingDaysAhead + 1))).status, 400, 'beyond horizon');
  assert.equal((await book(p2, d, '2025-02-30')).status, 400);
  assert.equal((await call('POST', '/api/appointments', { token: p2.token, body: { doctor_id: d.user.id } })).status, 400, 'date missing');
  assert.equal((await call('POST', '/api/appointments', { token: p2.token, body: { appointment_date: day(1) } })).status, 400, 'doctor missing');
  assert.equal((await book(p2, d, day(5), { reason: 'x' })).status, 400, 'reason too short');
  assert.equal((await book(p2, d, day(6), { reason: 'y'.repeat(501) })).status, 400, 'reason too long');
  assert.equal((await call('POST', '/api/appointments', { token: p2.token, body: { doctor_id: 99999999999, appointment_date: day(1) } })).status, 400, 'overflow id');
});

test('a patient cannot book on behalf of someone else; admin must name the patient', async () => {
  const d = await register('doctor');
  const a = await register('patient');
  const b = await register('patient');
  const r = await book(a, d, day(1), { patient_id: b.user.id });
  assert.equal(r.status, 201);
  assert.equal(r.body.data.patient_id, a.user.id, 'patient_id from a patient is ignored');
  assert.equal((await call('POST', '/api/appointments', { token: admin.token, body: { doctor_id: d.user.id, appointment_date: day(1) } })).status, 400, 'admin without patient_id');
  assert.equal((await call('POST', '/api/appointments', { token: admin.token, body: { doctor_id: d.user.id, appointment_date: day(1), patient_id: d.user.id } })).status, 404, 'a doctor is not a patient');
  assert.equal((await call('POST', '/api/appointments', { token: admin.token, body: { doctor_id: d.user.id, appointment_date: day(1), patient_id: 424242 } })).status, 404);
});

test('queue numbers: per doctor, per day, independent and never reused', async () => {
  const d1 = await register('doctor');
  const d2 = await register('doctor');
  const [a, b, c] = [await register('patient'), await register('patient'), await register('patient')];
  assert.equal((await book(a, d1, day(7))).body.data.queue_number, 1);
  assert.equal((await book(a, d2, day(7))).body.data.queue_number, 1, 'other doctor restarts at 1');
  assert.equal((await book(a, d1, day(8))).body.data.queue_number, 1, 'other day restarts at 1');
  const bb = await book(b, d1, day(7));
  assert.equal(bb.body.data.queue_number, 2);
  await call('PATCH', `/api/appointments/${bb.body.data.id}/status`, { token: b.token, body: { status: 'cancelled' } });
  const cc = await book(c, d1, day(7));
  assert.equal(cc.body.data.queue_number, 3, 'cancelled number is not recycled');
  // cancel then rebook same doctor/day is allowed and gets a fresh number
  const again = await book(b, d1, day(7));
  assert.equal(again.status, 201);
  assert.equal(again.body.data.queue_number, 4);
});

test('concurrent bookings get unique, gap-free queue numbers', async () => {
  const d = await register('doctor');
  const patients = await Promise.all(Array.from({ length: 10 }, () => register('patient')));
  const results = await Promise.all(patients.map((p) => book(p, d, day(9))));
  assert.ok(results.every((r) => r.status === 201), results.map((r) => r.status).join(','));
  const nums = results.map((r) => r.body.data.queue_number).sort((x, y) => x - y);
  assert.deepEqual(nums, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('double booking is blocked per doctor/day but allowed across doctors and days', async () => {
  const d1 = await register('doctor');
  const d2 = await register('doctor');
  const p = await register('patient');
  assert.equal((await book(p, d1, day(2))).status, 201);
  assert.equal((await book(p, d1, day(2))).status, 409);
  assert.equal((await book(p, d2, day(2))).status, 201, 'different doctor');
  assert.equal((await book(p, d1, day(3))).status, 201, 'different day');
});

// ---------------------------------------------------------------- status machine
test('status transitions: terminal states, one-at-a-time serving, validation', async () => {
  const d = await register('doctor');
  const [p1, p2] = [await register('patient'), await register('patient')];
  const a1 = (await book(p1, d, day(2))).body.data;
  const a2 = (await book(p2, d, day(2))).body.data;
  const patch = (appt, token, status) => call('PATCH', `/api/appointments/${appt.id}/status`, { token, body: { status } });

  for (const bad of ['booked', 'nope', '', null, 1]) assert.equal((await patch(a1, d.token, bad)).status, 400, String(bad));
  assert.equal((await call('PATCH', `/api/appointments/${a1.id}/status`, { token: d.token, body: {} })).status, 400);

  assert.equal((await patch(a1, d.token, 'in_progress')).status, 200);
  assert.equal((await patch(a2, d.token, 'in_progress')).status, 409, 'cannot serve two patients at once');
  assert.equal((await call('PUT', `/api/appointments/${a2.id}`, { token: admin.token, body: { status: 'in_progress' } })).status, 409, 'admin path obeys the same rule');
  assert.equal((await patch(a1, d.token, 'completed')).status, 200);
  assert.equal((await patch(a2, d.token, 'in_progress')).status, 200, 'free again once the first is done');

  assert.equal((await patch(a1, d.token, 'cancelled')).status, 409, 'completed is final');
  assert.equal((await patch(a1, p1.token, 'cancelled')).status, 409, 'patient cannot cancel a completed visit');
  assert.equal((await patch(a1, d.token, 'in_progress')).status, 409);

  // patient may cancel their own in-progress one? yes (leaves the clinic), then it is final
  assert.equal((await patch(a2, p2.token, 'cancelled')).status, 200);
  assert.equal((await patch(a2, d.token, 'completed')).status, 409);
  assert.equal((await patch({ id: 424242 }, d.token, 'completed')).status, 404);
});

// ---------------------------------------------------------------- admin appointment edits
test('admin PUT appointment: reschedule rules, conflicts, unchanged values keep their queue number', async () => {
  const d1 = await register('doctor');
  const d2 = await register('doctor');
  const p = await register('patient');
  const q = await register('patient');
  const a = (await book(p, d1, day(2))).body.data; // d1 day2 #1
  const b = (await book(q, d1, day(2))).body.data; // d1 day2 #2
  const put = (id, body) => call('PUT', `/api/appointments/${id}`, { token: admin.token, body });

  const same = await put(b.id, { appointment_date: day(2), doctor_id: d1.user.id, reason: 'just the reason' });
  assert.equal(same.body.data.queue_number, 2, 'no move -> same number');
  assert.equal(same.body.data.reason, 'just the reason');

  const toD2 = await put(b.id, { doctor_id: d2.user.id });
  assert.equal(toD2.body.data.queue_number, 1, 'moved to another doctor -> numbered there');
  assert.equal(toD2.body.data.doctor_name, d2.user.name);

  assert.equal((await put(b.id, { doctor_id: p.user.id })).status, 404, 'target must be a doctor');
  assert.equal((await put(b.id, { doctor_id: 999999 })).status, 404);
  assert.equal((await put(b.id, { appointment_date: day(-2) })).status, 400, 'cannot move into the past');
  assert.equal((await put(b.id, {})).status, 400, 'empty update');
  assert.equal((await put(b.id, { status: 'weird' })).status, 400);
  assert.equal((await put(424242, { reason: 'abc' })).status, 404);

  // patient already has an active booking with d1 on day2 (a); moving b's patient onto that slot must 409
  const c = (await book(q, d1, day(3))).body.data;
  assert.equal((await put(c.id, { appointment_date: day(2) })).status, 200, 'q has no active d1/day2 booking now (b moved away)');
  assert.equal((await book(p, d1, day(4))).status, 201);
  const clash = (await book(p, d1, day(5))).body.data;
  assert.equal((await put(clash.id, { appointment_date: day(2) })).status, 409, 'p already active with d1 on day2 (a)');

  // reopening a cancelled booking while another active one exists -> 409
  await call('PATCH', `/api/appointments/${a.id}/status`, { token: p.token, body: { status: 'cancelled' } });
  const a2 = await book(p, d1, day(2));
  assert.equal(a2.status, 201, 'rebook after cancel');
  assert.equal((await put(a.id, { status: 'booked' })).status, 409, 'cannot reopen: duplicate active booking');
});

// ---------------------------------------------------------------- scoping & visibility
test('list filters never widen scope', async () => {
  const d = await register('doctor');
  const d2 = await register('doctor');
  const a = await register('patient');
  const b = await register('patient');
  await book(a, d, day(2));
  await book(b, d, day(2));
  await book(b, d2, day(2));

  // patient passes another patient's id / another doctor in filters
  const r1 = await call('GET', `/api/appointments?patient_id=${b.user.id}`, { token: a.token });
  assert.equal(r1.body.meta.total, 1);
  assert.equal(r1.body.data[0].patient_id, a.user.id);

  // doctor asks for another doctor's appointments
  const r2 = await call('GET', `/api/appointments?doctor_id=${d2.user.id}`, { token: d.token });
  assert.equal(r2.body.meta.total, 2);
  assert.ok(r2.body.data.every((x) => x.doctor_id === d.user.id));

  // admin filters work
  const r3 = await call('GET', `/api/appointments?doctor_id=${d2.user.id}&patient_id=${b.user.id}&date=${day(2)}&status=booked`, { token: admin.token });
  assert.equal(r3.body.meta.total, 1);
  assert.equal((await call('GET', `/api/appointments?date=${day(60)}`, { token: admin.token })).body.meta.total, 0);

  // pagination
  const p1 = await call('GET', `/api/appointments?doctor_id=${d.user.id}&limit=1&page=2`, { token: admin.token });
  assert.equal(p1.body.data.length, 1);
  assert.equal(p1.body.meta.pages, 2);
});

test('queue endpoint: cancelled hidden, names masked for patients, validation, unknown/inactive doctor', async () => {
  const d = await register('doctor');
  const [a, b, c] = [await register('patient'), await register('patient'), await register('patient')];
  const aa = (await book(a, d, day(2))).body.data;
  await book(b, d, day(2));
  const cc = (await book(c, d, day(2))).body.data;
  await call('PATCH', `/api/appointments/${cc.id}/status`, { token: c.token, body: { status: 'cancelled' } });

  const asPatient = (await call('GET', `/api/appointments/queue?doctor_id=${d.user.id}&date=${day(2)}`, { token: a.token })).body.data;
  assert.equal(asPatient.entries.length, 2, 'cancelled excluded');
  assert.equal(asPatient.waiting, 2);
  assert.equal(asPatient.now_serving, null);
  assert.equal(asPatient.entries[0].patient_name, a.user.name);
  assert.equal(asPatient.entries[1].patient_name, null);
  assert.equal(asPatient.entries[1].patient_id, undefined, "other patient's id not leaked");
  assert.equal(asPatient.entries[1].appointment_id, undefined);
  assert.ok(!JSON.stringify(asPatient).includes(b.user.name));
  assert.ok(!JSON.stringify(asPatient).includes(b.email));

  const asDoctor = (await call('GET', `/api/appointments/queue?doctor_id=${d.user.id}&date=${day(2)}`, { token: d.token })).body.data;
  assert.equal(asDoctor.entries[1].patient_name, b.user.name, 'doctor sees names');

  await call('PATCH', `/api/appointments/${aa.id}/status`, { token: d.token, body: { status: 'in_progress' } });
  const serving = (await call('GET', `/api/appointments/queue?doctor_id=${d.user.id}&date=${day(2)}`, { token: b.token })).body.data;
  assert.equal(serving.now_serving, 1);
  assert.equal(serving.waiting, 1);

  assert.equal((await call('GET', `/api/appointments/queue?doctor_id=${d.user.id}&date=nope`, { token: a.token })).status, 400);
  assert.equal((await call('GET', '/api/appointments/queue?doctor_id=999999', { token: a.token })).status, 404);
  assert.equal((await call('GET', `/api/appointments/queue?doctor_id=${a.user.id}`, { token: a.token })).status, 404, 'a patient id is not a doctor');
  assert.equal((await call('GET', `/api/appointments/queue?doctor_id=${d.user.id}`)).status, 401);
  const emptyDay = (await call('GET', `/api/appointments/queue?doctor_id=${d.user.id}&date=${day(30)}`, { token: a.token })).body.data;
  assert.deepEqual(emptyDay.entries, []);
});

// ---------------------------------------------------------------- user management consistency
test('deactivating a doctor: hidden from patients, cannot be booked, cannot log in', async () => {
  const d = await register('doctor');
  const p = await register('patient');
  assert.equal((await call('GET', `/api/doctors/${d.user.id}`, { token: p.token })).status, 200);
  assert.equal((await call('PUT', `/api/doctors/${d.user.id}`, { token: admin.token, body: { is_active: false } })).status, 200);

  assert.equal((await call('GET', `/api/doctors/${d.user.id}`, { token: p.token })).status, 404, 'patient cannot open inactive doctor');
  assert.equal((await call('GET', `/api/doctors/${d.user.id}`, { token: admin.token })).status, 200, 'admin still can');
  const listP = await call('GET', `/api/doctors?search=${encodeURIComponent(d.user.name)}`, { token: p.token });
  assert.equal(listP.body.meta.total, 0);
  const listA = await call('GET', `/api/doctors?search=${encodeURIComponent(d.user.name)}`, { token: admin.token });
  assert.equal(listA.body.meta.total, 1);

  assert.equal((await book(p, d, day(2))).status, 404);
  assert.equal((await call('GET', '/api/auth/me', { token: d.token })).status, 401, 'existing session dies');
  assert.equal((await call('POST', '/api/auth/login', { body: { email: d.email, password: strong } })).status, 403);

  assert.equal((await call('PUT', `/api/doctors/${d.user.id}`, { token: admin.token, body: { is_active: true } })).status, 200, 'reactivate');
  assert.equal((await call('POST', '/api/auth/login', { body: { email: d.email, password: strong } })).status, 200);
});

test('role-pinned routes and list purity', async () => {
  const d = await register('doctor');
  const p = await register('patient');
  const docs = await call('GET', '/api/doctors?limit=100', { token: p.token });
  assert.ok(docs.body.data.every((u) => u.role === 'doctor'), 'only doctors in /doctors');
  const pats = await call('GET', '/api/patients?limit=100', { token: admin.token });
  assert.ok(pats.body.data.every((u) => u.role === 'patient'), 'only patients in /patients');
  assert.ok(pats.body.data.every((u) => u.password_hash === undefined && u.password === undefined));
  assert.equal((await call('GET', `/api/patients/${d.user.id}`, { token: admin.token })).status, 404);
  assert.equal((await call('GET', `/api/doctors/${p.user.id}`, { token: admin.token })).status, 404);
  assert.equal((await call('DELETE', `/api/doctors/${p.user.id}`, { token: admin.token })).status, 404, 'cannot delete a patient through /doctors');
  assert.equal((await call('GET', `/api/doctors/${admin.user.id}`, { token: admin.token })).status, 404, 'admins are not listed as doctors');
});

test('admin user creation/update edge cases', async () => {
  const post = (path, body) => call('POST', path, { token: admin.token, body });
  assert.equal((await post('/api/patients', { name: 'Role Mismatch', email: 'rm@edge.com', password: strong, role: 'doctor' })).status, 400, 'role literal enforced on /patients');
  assert.equal((await post('/api/doctors', { name: 'No Spec', email: 'ns@edge.com', password: strong })).status, 400);
  assert.equal((await post('/api/users', { name: 'Doc Via Users', email: 'dvu@edge.com', password: strong, role: 'doctor' })).status, 400, 'doctor needs specialization on /users too');

  const newAdmin = await post('/api/users', { name: 'Second Admin', email: 'admin2@edge.com', password: strong, role: 'admin' });
  assert.equal(newAdmin.status, 201);
  const login = await call('POST', '/api/auth/login', { body: { email: 'admin2@edge.com', password: strong } });
  assert.equal(login.status, 200);
  assert.equal((await call('GET', '/api/admin/stats', { token: login.body.data.token })).status, 200, 'created admin has admin powers');

  assert.equal((await post('/api/patients', { name: 'Dup', email: 'admin2@edge.com', password: strong })).status, 409);

  const doc = (await post('/api/doctors', { name: 'Keep Spec', email: 'ks@edge.com', password: strong, specialization: 'ENT' })).body.data;
  assert.equal((await call('PUT', `/api/doctors/${doc.id}`, { token: admin.token, body: { specialization: null } })).status, 400, 'doctor cannot lose specialization');
  assert.equal((await call('PUT', `/api/doctors/${doc.id}`, { token: admin.token, body: { password: 'weak' } })).status, 400);
  const pw = await call('PUT', `/api/doctors/${doc.id}`, { token: admin.token, body: { password: 'Brandnew123' } });
  assert.equal(pw.status, 200);
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'ks@edge.com', password: 'Brandnew123' } })).status, 200, 'admin password reset works');
  assert.equal((await call('POST', '/api/auth/login', { body: { email: 'ks@edge.com', password: strong } })).status, 401, 'old password dead');
  assert.equal((await call('PUT', `/api/doctors/${doc.id}`, { token: admin.token, body: { email: 'KS-NEW@Edge.com' } })).body.data.email, 'ks-new@edge.com');
  assert.equal((await call('PUT', `/api/doctors/${doc.id}`, { token: admin.token, body: { role: 'admin' } })).status, 400, 'role cannot be changed (only unknown field)');

  // admin cannot lock themselves out / delete themselves
  assert.equal((await call('PUT', `/api/users/${admin.user.id}`, { token: admin.token, body: { is_active: false } })).status, 400);
  assert.equal((await call('DELETE', `/api/users/${admin.user.id}`, { token: admin.token })).status, 400);
  assert.equal((await call('DELETE', '/api/users/424242', { token: admin.token })).status, 404);
});

test('deleting a doctor removes their appointments, patients unaffected', async () => {
  const d = await register('doctor');
  const p = await register('patient');
  const a = (await book(p, d, day(2))).body.data;
  assert.equal((await call('DELETE', `/api/doctors/${d.user.id}`, { token: admin.token })).status, 200);
  assert.equal((await call('GET', `/api/appointments/${a.id}`, { token: admin.token })).status, 404);
  assert.equal((await call('GET', '/api/appointments', { token: p.token })).body.data.length, 0);
  assert.equal((await call('GET', '/api/auth/me', { token: p.token })).status, 200, 'patient untouched');
});

test('stats are consistent with the data', async () => {
  const s = (await call('GET', '/api/admin/stats', { token: admin.token })).body.data;
  const all = (await call('GET', '/api/appointments?limit=100', { token: admin.token })).body;
  assert.equal(s.appointments.total, all.meta.total);
  const sum = Object.values(s.appointments.by_status).reduce((x, y) => x + y, 0);
  assert.equal(sum, s.appointments.total);
  const users = (await call('GET', '/api/users?limit=1', { token: admin.token })).body.meta.total;
  assert.equal(Object.values(s.users).reduce((x, y) => x + y, 0), users);
});

// ---------------------------------------------------------------- misc HTTP behaviour
test('unknown routes/methods are clean JSON 404s; errors never leak internals', async () => {
  for (const [m, p] of [['GET', '/api/unknown'], ['GET', '/user'], ['POST', '/user/create/extra'], ['GET', '/user/create'], ['PATCH', '/api/doctors'], ['PUT', '/api/auth/login'], ['DELETE', '/api/auth/me']]) {
    const r = await call(m, p, { token: admin.token });
    assert.equal(r.status, 404, `${m} ${p}`);
    assert.equal(r.body.success, false);
    assert.ok(!/stack|node_modules|at /.test(r.text.replace('at ', '')), 'no stack trace');
  }
  const err = await call('POST', '/api/auth/login', { body: { email: 'bad' } });
  assert.ok(Array.isArray(err.body.errors));
  assert.ok(err.body.errors.every((e) => e.location && e.message));
});

test('security headers and CORS', async () => {
  const res = await fetch(`${base}/health`, { headers: { Origin: 'http://localhost:5173' } });
  assert.equal(res.headers.get('x-powered-by'), null, 'express fingerprint hidden by helmet');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(res.headers.get('access-control-allow-origin'));
  const pre = await fetch(`${base}/api/appointments`, { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,content-type' } });
  assert.ok(pre.status === 204 || pre.status === 200, `preflight ${pre.status}`);
});

// ---------------------------------------------------------------- owner edit (PUT) rules
test('PUT /appointments/:id: owner patient or admin only, booked only, never status', async () => {
  const d = await register('doctor');
  const d2 = await register('doctor');
  const [owner, other] = [await register('patient'), await register('patient')];
  const a = (await book(owner, d, day(2), { reason: 'Original reason' })).body.data;
  const put = (who, id, body) => call('PUT', `/api/appointments/${id}`, { token: who.token, body });

  const ok = await put(owner, a.id, { reason: 'Updated reason', appointment_date: day(3) });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.body.data.reason, 'Updated reason');
  assert.equal(ok.body.data.appointment_date, day(3));
  assert.equal((await put(owner, a.id, { doctor_id: d2.user.id })).body.data.doctor_id, d2.user.id, 'owner can switch doctor');

  assert.equal((await put(other, a.id, { reason: 'Not mine at all' })).status, 403, 'someone else cannot edit it');
  assert.equal((await put(d2, a.id, { reason: 'Doctors do not edit' })).status, 403, 'doctor cannot PUT');
  assert.equal((await put(owner, a.id, { status: 'completed' })).status, 403, 'patient cannot set status');
  assert.equal((await put(owner, a.id, {})).status, 400);
  assert.equal((await put(owner, a.id, { appointment_date: day(-1) })).status, 400, 'no past dates');
  assert.equal((await call('PUT', `/api/appointments/${a.id}`, { body: { reason: 'anonymous' } })).status, 401);

  await call('PATCH', `/api/appointments/${a.id}/status`, { token: d2.token, body: { status: 'in_progress' } });
  assert.equal((await put(owner, a.id, { reason: 'Too late to edit' })).status, 409, 'in progress is locked for patients');
  assert.equal((await call('PUT', `/api/appointments/${a.id}`, { token: admin.token, body: { reason: 'Admin may still edit' } })).status, 200);
});
