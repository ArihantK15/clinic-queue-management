// Demo data: node src/seed.js   (idempotent, safe to re-run)
import { config } from './config.js';
import { initDb, closeDb } from './db.js';
import * as users from './services/userService.js';
import * as appointments from './services/appointmentService.js';
import { todayStr } from './utils/sql.js';

await initDb();
await users.ensureAdmin({ ...config.admin, password: config.admin.password || 'Admin@123' });

const ensure = async (data) => {
  const existing = await users.findAuthByEmail(data.email);
  return existing ? users.findById(existing.id) : users.create(data);
};

const pass = 'Password1';
const drA = await ensure({ name: 'Dr. Asha Rao', email: 'asha.rao@clinic.com', password: pass, role: 'doctor', specialization: 'General Physician', phone: '9000000001' });
const drB = await ensure({ name: 'Dr. Vikram Shah', email: 'vikram.shah@clinic.com', password: pass, role: 'doctor', specialization: 'Cardiologist', phone: '9000000002' });
const p1 = await ensure({ name: 'Rahul Verma', email: 'rahul@mail.com', password: pass, role: 'patient', phone: '9111111111', gender: 'male', dob: '1998-04-12' });
const p2 = await ensure({ name: 'Priya Nair', email: 'priya@mail.com', password: pass, role: 'patient', phone: '9222222222', gender: 'female', dob: '2001-09-30' });

const { total } = await appointments.list({ id: 0, role: 'admin' }, { page: 1, limit: 1 });
if (total === 0) {
  const today = todayStr();
  await appointments.create(p1, { doctor_id: drA.id, appointment_date: today, reason: 'Fever and cold' });
  await appointments.create(p2, { doctor_id: drA.id, appointment_date: today, reason: 'Routine check-up' });
  await appointments.create(p1, { doctor_id: drB.id, appointment_date: today, reason: 'Chest discomfort' });
}

console.log('Seeded. Logins (password for all demo users: Password1)');
console.log(`  admin   ${config.admin.email} / ${config.admin.password || 'Admin@123'}`);
for (const u of [drA, drB, p1, p2]) console.log(`  ${u.role.padEnd(7)} ${u.email}`);
await closeDb();
