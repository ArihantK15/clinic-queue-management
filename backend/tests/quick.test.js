// The "no JSON" demo URLs: everything driven by query strings / form bodies, as a person would in Postman.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'test';
process.env.PGLITE_DIR = 'memory';
process.env.DATABASE_URL = '';
process.env.CLINIC_TZ = 'UTC';
process.env.LENIENT_INPUT = 'true';

const { default: app } = await import('../src/app.js');
const { config } = await import('../src/config.js');
const { initDb, closeDb } = await import('../src/db.js');
const { ensureAdmin } = await import('../src/services/userService.js');

let server;
let base;
const t = {};
const strong = 'Password1';
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const q = (o) => new URLSearchParams(o).toString();

/** method + url only: no body, no Content-Type, token optionally in the header */
const go = async (method, url, { token, form, multipart } = {}) => {
  const init = { method, headers: token ? { Authorization: `Bearer ${token}` } : {} };
  if (form) { init.body = new URLSearchParams(form); }
  if (multipart) { const fd = new FormData(); for (const [k, v] of Object.entries(multipart)) fd.append(k, v); init.body = fd; }
  const res = await fetch(`${base}${url}`, init);
  const text = await res.text();
  let body = null;
  try { body = JSON.parse(text); } catch { /* */ }
  return { status: res.status, body, text };
};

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

test('index lists the quick URLs', async () => {
  const r = await go('GET', '/');
  assert.equal(r.status, 200);
  assert.ok(r.body.doctor.includes('POST /doctor/create'));
});

test('register + login with query params only', async () => {
  const p = await go('POST', '/register?' + q({ name: 'Rahul Verma', email: 'rahul@q.com', password: strong, phone: '9876543210', gender: 'male', dob: '1998-04-12' }));
  assert.equal(p.status, 201, p.text);
  assert.equal(p.body.data.user.role, 'patient');
  t.p = p.body.data;

  const d = await go('POST', '/register?' + q({ name: 'Dr Asha', email: 'asha@q.com', password: strong, role: 'doctor', specialization: 'GP' }));
  assert.equal(d.status, 201, d.text);
  t.d = d.body.data;

  const bad = await go('POST', '/register?' + q({ name: 'X', email: 'nope', password: '1' }));
  assert.equal(bad.status, 400);
  assert.ok(bad.body.errors.length >= 3);
  assert.equal((await go('POST', '/register?' + q({ name: 'Evil', email: 'e@q.com', password: strong, role: 'admin' }))).status, 400);

  const l = await go('POST', '/login?' + q({ email: 'admin@clinic.com', password: 'Admin@123' }));
  assert.equal(l.status, 200);
  t.a = l.body.data;
  assert.equal((await go('POST', '/login?' + q({ email: 'admin@clinic.com', password: 'wrong123' }))).status, 401);
  assert.equal((await go('POST', '/login')).status, 400, 'missing fields -> validation error, not a crash');
});

test('same endpoints accept x-www-form-urlencoded and Postman form-data bodies', async () => {
  const f = await go('POST', '/register', { form: { name: 'Form Patient', email: 'form@q.com', password: strong } });
  assert.equal(f.status, 201, f.text);
  const m = await go('POST', '/register', { multipart: { name: 'Multi Patient', email: 'multi@q.com', password: strong } });
  assert.equal(m.status, 201, m.text);
  assert.equal((await go('POST', '/login', { form: { email: 'form@q.com', password: strong } })).status, 200);
  assert.equal((await go('POST', '/login', { multipart: { email: 'multi@q.com', password: strong } })).status, 200);

  // explicit body value beats the query string
  const both = await go('POST', '/login?' + q({ email: 'nobody@q.com', password: 'whatever1' }), { form: { email: 'form@q.com', password: strong } });
  assert.equal(both.status, 200);

  // file uploads are refused cleanly
  const fd = new FormData();
  fd.append('name', 'x');
  fd.append('avatar', new Blob(['abc']), 'a.png');
  const up = await fetch(`${base}/register`, { method: 'POST', body: fd });
  assert.equal(up.status, 400);
});

test('token can travel in the URL: ?token=', async () => {
  const viaUrl = await go('GET', `/me?token=${t.p.token}`);
  assert.equal(viaUrl.status, 200);
  assert.equal(viaUrl.body.data.email, 'rahul@q.com');
  assert.equal((await go('GET', '/me?token=garbage')).status, 401);
  assert.equal((await go('GET', '/me')).status, 401);
  assert.equal((await go('GET', '/me', { token: t.p.token })).status, 200, 'header still works');
});

test('admin: create / list / get / update / delete via short URLs', async () => {
  const tok = `token=${t.a.token}`;
  const c = await go('POST', `/doctor/create?${tok}&` + q({ name: 'Dr Vikram', email: 'vikram@q.com', password: strong, specialization: 'Cardiology' }));
  assert.equal(c.status, 201, c.text);
  assert.equal(c.body.data.role, 'doctor');
  const docId = c.body.data.id;

  assert.equal((await go('POST', `/doctor/create?${tok}&` + q({ name: 'No Spec', email: 'ns@q.com', password: strong }))).status, 400);
  assert.equal((await go('POST', `/patient/create?${tok}&` + q({ name: 'Pat Created', email: 'pc@q.com', password: strong, role: 'doctor' }))).status, 400);
  const u = await go('POST', `/user/create?${tok}&` + q({ name: 'Another Admin', email: 'adm2@q.com', password: strong, role: 'admin' }));
  assert.equal(u.status, 201);
  assert.equal(u.body.data.role, 'admin');
  assert.equal((await go('POST', `/user/create?${tok}&` + q({ name: 'Dup', email: 'adm2@q.com', password: strong }))).status, 409);

  const list = await go('GET', `/doctor/list?${tok}&` + q({ search: 'vikram', page: 1, limit: 5 }));
  assert.equal(list.body.meta.total, 1);
  assert.equal((await go('GET', `/user/list?${tok}&role=patient`)).body.data.every((x) => x.role === 'patient'), true);
  assert.equal((await go('GET', `/doctor/get/${docId}?${tok}`)).status, 200);
  assert.equal((await go('GET', `/patient/get/${docId}?${tok}`)).status, 404, 'role-pinned');
  assert.equal((await go('GET', `/doctor/get/abc?${tok}`)).status, 400);

  const up = await go('PUT', `/doctor/update/${docId}?${tok}&` + q({ specialization: 'Heart Specialist', phone: '9000000009' }));
  assert.equal(up.body.data.specialization, 'Heart Specialist');
  const off = await go('PUT', `/doctor/update/${docId}?${tok}&is_active=false`);
  assert.equal(off.body.data.is_active, false, '"false" string becomes boolean false');
  assert.equal((await go('PUT', `/doctor/update/${docId}?${tok}&is_active=maybe`)).status, 400);
  assert.equal((await go('PUT', `/doctor/update/${docId}?${tok}`)).status, 400, 'nothing to update');
  await go('PUT', `/doctor/update/${docId}?${tok}&is_active=true`);

  assert.equal((await go('DELETE', `/doctor/delete/${docId}?${tok}`)).status, 200);
  assert.equal((await go('GET', `/doctor/get/${docId}?${tok}`)).status, 404);
  assert.equal((await go('DELETE', `/user/delete/${t.a.user.id}?${tok}`)).status, 400, 'cannot delete self');
  const stats = await go('GET', `/admin/stats?${tok}`);
  assert.equal(stats.status, 200);
  assert.ok(stats.body.data.users.doctor >= 1);
});

test('patient journey: browse, book, queue, cancel (all via URL)', async () => {
  const tok = `token=${t.p.token}`;
  const docs = await go('GET', `/doctor/list?${tok}`);
  assert.equal(docs.status, 200);
  assert.ok(docs.body.data.some((x) => x.id === t.d.user.id));

  const date = day(1);
  const b = await go('POST', `/appointment/book?${tok}&` + q({ doctor_id: t.d.user.id, appointment_date: date, reason: 'Fever and cold' }));
  assert.equal(b.status, 201, b.text);
  assert.equal(b.body.data.queue_number, 1);
  t.appt = b.body.data;

  assert.equal((await go('POST', `/appointment/book?${tok}&` + q({ doctor_id: t.d.user.id, appointment_date: date }))).status, 409);
  assert.equal((await go('POST', `/appointment/book?${tok}&` + q({ doctor_id: t.d.user.id }))).status, 400, 'missing date');
  assert.equal((await go('POST', `/appointment/book?${tok}&` + q({ doctor_id: t.d.user.id, appointment_date: day(-1) }))).status, 400);

  const mine = await go('GET', `/appointment/list?${tok}`);
  assert.equal(mine.body.meta.total, 1);
  assert.equal((await go('GET', `/appointment/list?${tok}&status=booked&date=${date}`)).body.meta.total, 1);
  assert.equal((await go('GET', `/appointment/get/${t.appt.id}?${tok}`)).status, 200);
  const queue = await go('GET', `/appointment/queue?${tok}&` + q({ doctor_id: t.d.user.id, date }));
  assert.equal(queue.body.data.waiting, 1);
  assert.equal(queue.body.data.entries[0].is_mine, true);

  // forbidden things
  assert.equal((await go('GET', `/patient/list?${tok}`)).status, 403);
  assert.equal((await go('GET', `/user/list?${tok}`)).status, 403);
  assert.equal((await go('POST', `/doctor/create?${tok}&` + q({ name: 'Hack', email: 'h@q.com', password: strong, specialization: 'x1' }))).status, 403);
  assert.equal((await go('DELETE', `/appointment/delete/${t.appt.id}?${tok}`)).status, 403);
  assert.equal((await go('PUT', `/appointment/complete/${t.appt.id}?${tok}`)).status, 403, 'patient cannot complete');
  assert.equal((await go('PUT', `/appointment/start/${t.appt.id}?${tok}`)).status, 403);
  assert.equal((await go('GET', `/admin/stats?${tok}`)).status, 403);
});

test('doctor journey: start, complete, delete, and what they may not do', async () => {
  const tok = `token=${t.d.token}`;
  const list = await go('GET', `/appointment/list?${tok}`);
  assert.equal(list.body.meta.total, 1);
  assert.equal((await go('GET', `/patient/list?${tok}`)).status, 200, 'doctor can view patients');

  const start = await go('PUT', `/appointment/start/${t.appt.id}?${tok}`);
  assert.equal(start.body.data.status, 'in_progress');
  const queue = await go('GET', `/appointment/queue?${tok}&doctor_id=${t.d.user.id}&date=${t.appt.appointment_date}`);
  assert.equal(queue.body.data.now_serving, 1);
  const done = await go('PUT', `/appointment/complete/${t.appt.id}?${tok}`);
  assert.equal(done.body.data.status, 'completed');
  assert.equal((await go('PUT', `/appointment/cancel/${t.appt.id}?${tok}`)).status, 409, 'completed is final');
  assert.equal((await go('PUT', `/appointment/status/${t.appt.id}?${tok}&status=booked`)).status, 400);

  assert.equal((await go('DELETE', `/patient/delete/${t.p.user.id}?${tok}`)).status, 403);
  assert.equal((await go('PUT', `/patient/update/${t.p.user.id}?${tok}&name=Hacked`)).status, 403);
  assert.equal((await go('POST', `/patient/create?${tok}&` + q({ name: 'Nope Nope', email: 'n@q.com', password: strong }))).status, 403);

  assert.equal((await go('DELETE', `/appointment/delete/${t.appt.id}?${tok}`)).status, 200);
  assert.equal((await go('GET', `/appointment/get/${t.appt.id}?${tok}`)).status, 404);
});

test('patient cancels with one URL; admin books and reschedules via URL', async () => {
  const pt = `token=${t.p.token}`;
  const at = `token=${t.a.token}`;
  const b = await go('POST', `/appointment/book?${pt}&` + q({ doctor_id: t.d.user.id, appointment_date: day(2), reason: 'Check-up' }));
  const c = await go('PUT', `/appointment/cancel/${b.body.data.id}?${pt}`);
  assert.equal(c.body.data.status, 'cancelled');

  const ab = await go('POST', `/appointment/book?${at}&` + q({ patient_id: t.p.user.id, doctor_id: t.d.user.id, appointment_date: day(3) }));
  assert.equal(ab.status, 201, ab.text);
  const mv = await go('PUT', `/appointment/update/${ab.body.data.id}?${at}&` + q({ appointment_date: day(4), reason: 'Rescheduled' }));
  assert.equal(mv.body.data.appointment_date, day(4));
  assert.equal((await go('GET', `/appointment/list?${at}`)).status, 200);
  assert.equal((await go('DELETE', `/appointment/delete/${ab.body.data.id}?${at}`)).status, 200);
});

test('profile and password via URL; wrong methods are clean 404s', async () => {
  const tok = `token=${t.p.token}`;
  assert.equal((await go('PUT', `/me/update?${tok}&phone=9123456789`)).body.data.phone, '9123456789');
  assert.equal((await go('PUT', `/me/password?${tok}&` + q({ currentPassword: strong, newPassword: 'Another123' }))).status, 200);
  assert.equal((await go('POST', '/login?' + q({ email: 'rahul@q.com', password: 'Another123' }))).status, 200);
  assert.equal((await go('GET', '/user/create')).status, 404);
  assert.equal((await go('GET', `/appointment/book?${tok}`)).status, 404);
});

test('turning lenient input OFF disables query-driven writes and ?token=', async () => {
  config.lenientInput = false;
  try {
    assert.equal((await go('POST', '/login?' + q({ email: 'rahul@q.com', password: 'Another123' }))).status, 400, 'query no longer fills the body');
    assert.equal((await go('GET', `/me?token=${t.p.token}`)).status, 401, 'token in URL ignored');
    assert.equal((await go('GET', '/me', { token: t.p.token })).status, 200, 'header still fine');
    const json = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'rahul@q.com', password: 'Another123' }) });
    assert.equal(json.status, 200, 'JSON API unaffected');
  } finally {
    config.lenientInput = true;
  }
});
