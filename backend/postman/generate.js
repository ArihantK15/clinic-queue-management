// Generates Clinic-Queue-API.postman_collection.json  ->  npm run postman
// Import it in Postman, then run the collection top-to-bottom (Runner) or click through folder by folder.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'Clinic-Queue-API.postman_collection.json');

/** save('var', 'data.token') -> script line that stores a response field in a collection variable */
const save = (variable, expr) => `pm.collectionVariables.set('${variable}', pm.response.json().${expr});`;

const req = ({ name, method = 'GET', path: p, token, body, expect = 200, pre = '', after = [], description }) => ({
  name: `${name}  [${expect}]`,
  event: [
    ...(pre ? [{ listen: 'prerequest', script: { type: 'text/javascript', exec: [pre] } }] : []),
    {
      listen: 'test',
      script: {
        type: 'text/javascript',
        exec: [`pm.test('Status is ${expect}', () => pm.response.to.have.status(${expect}));`, ...after],
      },
    },
  ],
  request: {
    method,
    header: [{ key: 'Content-Type', value: 'application/json' }],
    ...(token ? { auth: { type: 'bearer', bearer: [{ key: 'token', value: `{{${token}}}`, type: 'string' }] } } : { auth: { type: 'noauth' } }),
    ...(body ? { body: { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } } } : {}),
    url: { raw: `{{baseUrl}}${p}`, host: ['{{baseUrl}}'], path: p.split('?')[0].split('/').filter(Boolean), ...(p.includes('?') ? { query: p.split('?')[1].split('&').map((kv) => ({ key: kv.split('=')[0], value: kv.split('=')[1] })) } : {}) },
    ...(description ? { description } : {}),
  },
});

const folder = (name, item, description) => ({ name, description, item });
const tomorrow = `pm.collectionVariables.set('apptDate', new Date(Date.now()+86400000).toISOString().slice(0,10));`;
const dayAfter = `pm.collectionVariables.set('apptDate2', new Date(Date.now()+2*86400000).toISOString().slice(0,10));`;

const collection = {
  info: {
    name: 'Clinic Queue Management API',
    description: 'Roles: patient, doctor, admin. Run folders in order (1 -> 7); tokens and ids are saved automatically.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:4000' },
    { key: 'adminEmail', value: 'admin@clinic.com' },
    { key: 'adminPassword', value: 'Admin@123' },
    { key: 'password', value: 'Password1' },
  ],
  item: [
    folder('0. Health', [
      req({ name: 'Health check', path: '/health' }),
      req({ name: 'API index', path: '/api' }),
    ]),

    folder('1. Auth', [
      req({
        name: 'Register patient',
        method: 'POST',
        path: '/api/auth/register',
        expect: 201,
        pre: `const s = Date.now(); pm.collectionVariables.set('patientEmail', 'patient'+s+'@mail.com'); pm.collectionVariables.set('patient2Email', 'patient2_'+s+'@mail.com'); pm.collectionVariables.set('doctorEmail', 'doctor'+s+'@clinic.com');`,
        body: { name: 'Rahul Verma', email: '{{patientEmail}}', password: '{{password}}', phone: '9876543210', gender: 'male', dob: '1998-04-12' },
        after: [save('patientToken', 'data.token'), save('patientId', 'data.user.id')],
      }),
      req({
        name: 'Register second patient',
        method: 'POST',
        path: '/api/auth/register',
        expect: 201,
        body: { name: 'Priya Nair', email: '{{patient2Email}}', password: '{{password}}' },
        after: [save('patient2Token', 'data.token'), save('patient2Id', 'data.user.id')],
      }),
      req({
        name: 'Register doctor',
        method: 'POST',
        path: '/api/auth/register',
        expect: 201,
        body: { name: 'Dr. Asha Rao', email: '{{doctorEmail}}', password: '{{password}}', role: 'doctor', specialization: 'General Physician' },
        after: [save('doctorToken', 'data.token'), save('doctorId', 'data.user.id')],
      }),
      req({
        name: 'Login admin',
        method: 'POST',
        path: '/api/auth/login',
        body: { email: '{{adminEmail}}', password: '{{adminPassword}}' },
        after: [save('adminToken', 'data.token')],
      }),
      req({ name: 'Login patient', method: 'POST', path: '/api/auth/login', body: { email: '{{patientEmail}}', password: '{{password}}' }, after: [save('patientToken', 'data.token')] }),
      req({ name: 'Login doctor', method: 'POST', path: '/api/auth/login', body: { email: '{{doctorEmail}}', password: '{{password}}' }, after: [save('doctorToken', 'data.token')] }),
      req({ name: 'Get my profile', path: '/api/auth/me', token: 'patientToken' }),
      req({ name: 'Update my profile', method: 'PUT', path: '/api/auth/me', token: 'patientToken', body: { phone: '9000011111' } }),
      req({ name: 'Change my password', method: 'PUT', path: '/api/auth/me/password', token: 'patientToken', body: { currentPassword: '{{password}}', newPassword: '{{password}}' } }),
    ], 'Register/login for all roles. Admin accounts cannot self-register.'),

    folder('2. Patient flow', [
      req({ name: 'Browse doctors', path: '/api/doctors', token: 'patientToken' }),
      req({
        name: 'Book appointment (gets queue number 1)',
        method: 'POST',
        path: '/api/appointments',
        token: 'patientToken',
        expect: 201,
        pre: tomorrow + dayAfter,
        body: { doctor_id: '{{doctorId}}', appointment_date: '{{apptDate}}', reason: 'Fever and body ache' },
        after: [save('appointmentId', 'data.id'), `pm.test('Queue number assigned', () => pm.expect(pm.response.json().data.queue_number).to.eql(1));`],
      }),
      req({
        name: 'Second patient books (queue number 2)',
        method: 'POST',
        path: '/api/appointments',
        token: 'patient2Token',
        expect: 201,
        body: { doctor_id: '{{doctorId}}', appointment_date: '{{apptDate}}', reason: 'Routine check-up' },
        after: [save('appointmentId2', 'data.id')],
      }),
      req({ name: 'Same patient books again (blocked)', method: 'POST', path: '/api/appointments', token: 'patientToken', expect: 409, body: { doctor_id: '{{doctorId}}', appointment_date: '{{apptDate}}' } }),
      req({ name: 'My appointments (only own)', path: '/api/appointments', token: 'patientToken' }),
      req({ name: 'Get one appointment', path: '/api/appointments/{{appointmentId}}', token: 'patientToken' }),
      req({ name: 'Live queue (others anonymised)', path: '/api/appointments/queue?doctor_id={{doctorId}}&date={{apptDate}}', token: 'patient2Token' }),
    ]),

    folder('3. Patient restrictions (all must be refused)', [
      req({ name: "Read another patient's appointment", path: '/api/appointments/{{appointmentId2}}', token: 'patientToken', expect: 403 }),
      req({ name: 'List patients', path: '/api/patients', token: 'patientToken', expect: 403 }),
      req({ name: 'Delete appointment', method: 'DELETE', path: '/api/appointments/{{appointmentId}}', token: 'patientToken', expect: 403 }),
      req({ name: 'Mark appointment completed', method: 'PATCH', path: '/api/appointments/{{appointmentId}}/status', token: 'patientToken', expect: 403, body: { status: 'completed' } }),
      req({ name: 'Admin stats', path: '/api/admin/stats', token: 'patientToken', expect: 403 }),
    ]),

    folder('4. Doctor flow', [
      req({ name: "View my appointments", path: '/api/appointments?date={{apptDate}}', token: 'doctorToken' }),
      req({ name: 'View patients (read only)', path: '/api/patients', token: 'doctorToken' }),
      req({ name: 'Call next patient (in_progress)', method: 'PATCH', path: '/api/appointments/{{appointmentId}}/status', token: 'doctorToken', body: { status: 'in_progress' } }),
      req({ name: 'Queue shows now_serving', path: '/api/appointments/queue?doctor_id={{doctorId}}&date={{apptDate}}', token: 'doctorToken' }),
      req({ name: 'Complete appointment', method: 'PATCH', path: '/api/appointments/{{appointmentId}}/status', token: 'doctorToken', body: { status: 'completed' } }),
      req({ name: 'Remove an appointment', method: 'DELETE', path: '/api/appointments/{{appointmentId2}}', token: 'doctorToken' }),
    ]),

    folder('5. Doctor restrictions (all must be refused)', [
      req({ name: 'Delete a patient', method: 'DELETE', path: '/api/patients/{{patientId}}', token: 'doctorToken', expect: 403 }),
      req({ name: 'Update a patient', method: 'PUT', path: '/api/patients/{{patientId}}', token: 'doctorToken', expect: 403, body: { name: 'Hacked' } }),
      req({ name: 'Add a doctor', method: 'POST', path: '/api/doctors', token: 'doctorToken', expect: 403, body: { name: 'X', email: 'x@x.com', password: 'Password1', specialization: 'ENT' } }),
      req({ name: 'Manage users', path: '/api/users', token: 'doctorToken', expect: 403 }),
    ]),

    folder('6. Admin (full access)', [
      req({ name: 'Dashboard stats', path: '/api/admin/stats', token: 'adminToken' }),
      req({ name: 'List all users (search + filter)', path: '/api/users?role=patient&search=pat&page=1&limit=10', token: 'adminToken' }),
      req({ name: 'List patients', path: '/api/patients', token: 'adminToken' }),
      req({ name: 'List doctors', path: '/api/doctors', token: 'adminToken' }),
      req({
        name: 'Create doctor',
        method: 'POST',
        path: '/api/doctors',
        token: 'adminToken',
        expect: 201,
        pre: `pm.collectionVariables.set('newDoctorEmail', 'newdoc'+Date.now()+'@clinic.com');`,
        body: { name: 'Dr. Vikram Shah', email: '{{newDoctorEmail}}', password: '{{password}}', specialization: 'Cardiologist' },
        after: [save('newDoctorId', 'data.id')],
      }),
      req({ name: 'Update doctor', method: 'PUT', path: '/api/doctors/{{newDoctorId}}', token: 'adminToken', body: { specialization: 'Cardiology' } }),
      req({ name: 'Update patient', method: 'PUT', path: '/api/patients/{{patientId}}', token: 'adminToken', body: { name: 'Rahul Verma (updated)' } }),
      req({ name: 'Deactivate patient 2', method: 'PUT', path: '/api/users/{{patient2Id}}', token: 'adminToken', body: { is_active: false } }),
      req({ name: 'Deactivated patient is locked out', path: '/api/auth/me', token: 'patient2Token', expect: 401 }),
      req({
        name: 'Book on behalf of a patient',
        method: 'POST',
        path: '/api/appointments',
        token: 'adminToken',
        expect: 201,
        body: { patient_id: '{{patientId}}', doctor_id: '{{newDoctorId}}', appointment_date: '{{apptDate}}', reason: 'Follow up' },
        after: [save('adminApptId', 'data.id')],
      }),
      req({ name: 'Reschedule appointment', method: 'PUT', path: '/api/appointments/{{adminApptId}}', token: 'adminToken', body: { appointment_date: '{{apptDate2}}', reason: 'Rescheduled' } }),
      req({ name: 'View all appointments', path: '/api/appointments', token: 'adminToken' }),
      req({ name: 'Delete appointment', method: 'DELETE', path: '/api/appointments/{{adminApptId}}', token: 'adminToken' }),
      req({ name: 'Delete doctor', method: 'DELETE', path: '/api/doctors/{{newDoctorId}}', token: 'adminToken' }),
      req({ name: 'Delete patient (cascades their appointments)', method: 'DELETE', path: '/api/patients/{{patientId}}', token: 'adminToken' }),
    ]),

    folder('7. Validation & security errors', [
      req({ name: 'Weak password + bad email', method: 'POST', path: '/api/auth/register', expect: 400, body: { name: 'A', email: 'nope', password: '123' } }),
      req({ name: 'Self-register as admin', method: 'POST', path: '/api/auth/register', expect: 400, body: { name: 'Evil', email: 'evil@x.com', password: 'Password1', role: 'admin' } }),
      req({ name: 'Wrong password', method: 'POST', path: '/api/auth/login', expect: 401, body: { email: '{{adminEmail}}', password: 'WrongPass1' } }),
      req({ name: 'No token', path: '/api/appointments', expect: 401 }),
      req({ name: 'Invalid token', path: '/api/appointments', token: 'doesNotExist', expect: 401 }),
      req({ name: 'Unknown route', path: '/api/nothing', expect: 404 }),
    ]),
  ],
};

fs.writeFileSync(out, JSON.stringify(collection, null, 2));
console.log(`Wrote ${out}`);

// ------------------------------------------------------------------------------------------------
// Second collection: "Quick URLs", no JSON anywhere. Fields are query params, token is ?token=...
// ------------------------------------------------------------------------------------------------
const T = (name) => `token={{${name}}}`;
const quick = {
  info: {
    name: 'Clinic Queue API: Quick URLs (no JSON)',
    description: 'Every request is just METHOD + URL. Fields go in the query string; the JWT goes in ?token=. Run folders in order.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:4000' },
    { key: 'adminEmail', value: 'admin@clinic.com' },
    { key: 'adminPassword', value: 'Admin@123' },
    { key: 'password', value: 'Password1' },
  ],
  item: [
    folder('0. Index', [req({ name: 'All quick URLs', path: '/' })]),
    folder('1. Register & login', [
      req({ name: 'Register patient', method: 'POST', expect: 201,
        pre: `const s = Date.now(); pm.collectionVariables.set('patientEmail','patient'+s+'@mail.com'); pm.collectionVariables.set('patient2Email','patient2_'+s+'@mail.com'); pm.collectionVariables.set('doctorEmail','doctor'+s+'@clinic.com');`,
        path: '/register?name=Rahul Verma&email={{patientEmail}}&password={{password}}&phone=9876543210&gender=male&dob=1998-04-12',
        after: [save('patientToken', 'data.token'), save('patientId', 'data.user.id')] }),
      req({ name: 'Register 2nd patient', method: 'POST', expect: 201, path: '/register?name=Priya Nair&email={{patient2Email}}&password={{password}}',
        after: [save('patient2Token', 'data.token'), save('patient2Id', 'data.user.id')] }),
      req({ name: 'Register doctor', method: 'POST', expect: 201, path: '/register?name=Dr Asha Rao&email={{doctorEmail}}&password={{password}}&role=doctor&specialization=General Physician',
        after: [save('doctorToken', 'data.token'), save('doctorId', 'data.user.id')] }),
      req({ name: 'Login admin', method: 'POST', path: '/login?email={{adminEmail}}&password={{adminPassword}}', after: [save('adminToken', 'data.token')] }),
      req({ name: 'Login patient', method: 'POST', path: '/login?email={{patientEmail}}&password={{password}}', after: [save('patientToken', 'data.token')] }),
      req({ name: 'My profile', path: `/me?${T('patientToken')}` }),
      req({ name: 'Update my profile', method: 'PUT', path: `/me/update?${T('patientToken')}&phone=9000011111` }),
    ]),
    folder('2. Patient', [
      req({ name: 'Browse doctors', path: `/doctor/list?${T('patientToken')}` }),
      req({ name: 'Book appointment', method: 'POST', expect: 201, pre: tomorrow + dayAfter,
        path: `/appointment/book?${T('patientToken')}&doctor_id={{doctorId}}&appointment_date={{apptDate}}&reason=Fever and body ache`,
        after: [save('appointmentId', 'data.id')] }),
      req({ name: '2nd patient books', method: 'POST', expect: 201, path: `/appointment/book?${T('patient2Token')}&doctor_id={{doctorId}}&appointment_date={{apptDate}}&reason=Check-up`,
        after: [save('appointmentId2', 'data.id')] }),
      req({ name: 'Book same doctor/day again (blocked)', method: 'POST', expect: 409, path: `/appointment/book?${T('patientToken')}&doctor_id={{doctorId}}&appointment_date={{apptDate}}` }),
      req({ name: 'My appointments', path: `/appointment/list?${T('patientToken')}` }),
      req({ name: 'Edit my appointment (owner)', method: 'PUT', path: `/appointment/update/{{appointmentId}}?${T('patientToken')}&reason=Fever, cough and body ache` }),
      req({ name: 'Live queue', path: `/appointment/queue?${T('patient2Token')}&doctor_id={{doctorId}}&date={{apptDate}}` }),
    ]),
    folder('3. Patient is refused', [
      req({ name: 'List patients', path: `/patient/list?${T('patientToken')}`, expect: 403 }),
      req({ name: "Edit someone else's appointment", method: 'PUT', path: `/appointment/update/{{appointmentId2}}?${T('patientToken')}&reason=hijack attempt`, expect: 403 }),
      req({ name: 'Delete appointment', method: 'DELETE', path: `/appointment/delete/{{appointmentId}}?${T('patientToken')}`, expect: 403 }),
      req({ name: 'Complete appointment', method: 'PUT', path: `/appointment/complete/{{appointmentId}}?${T('patientToken')}`, expect: 403 }),
      req({ name: 'Admin stats', path: `/admin/stats?${T('patientToken')}`, expect: 403 }),
    ]),
    folder('4. Doctor', [
      req({ name: 'My appointments', path: `/appointment/list?${T('doctorToken')}` }),
      req({ name: 'View patients (read only)', path: `/patient/list?${T('doctorToken')}` }),
      req({ name: 'Call patient in', method: 'PUT', path: `/appointment/start/{{appointmentId}}?${T('doctorToken')}` }),
      req({ name: 'Complete visit', method: 'PUT', path: `/appointment/complete/{{appointmentId}}?${T('doctorToken')}` }),
      req({ name: 'Remove appointment', method: 'DELETE', path: `/appointment/delete/{{appointmentId2}}?${T('doctorToken')}` }),
    ]),
    folder('5. Doctor is refused', [
      req({ name: 'Delete patient', method: 'DELETE', path: `/patient/delete/{{patientId}}?${T('doctorToken')}`, expect: 403 }),
      req({ name: 'Update patient', method: 'PUT', path: `/patient/update/{{patientId}}?${T('doctorToken')}&name=Hacked`, expect: 403 }),
      req({ name: 'Create doctor', method: 'POST', path: `/doctor/create?${T('doctorToken')}&name=X Y&email=x@y.com&password=Password1&specialization=ENT`, expect: 403 }),
    ]),
    folder('6. Admin (everything)', [
      req({ name: 'Dashboard stats', path: `/admin/stats?${T('adminToken')}` }),
      req({ name: 'All users (filter + search)', path: `/user/list?${T('adminToken')}&role=patient&search=pat&page=1&limit=10` }),
      req({ name: 'Create doctor', method: 'POST', expect: 201, pre: `pm.collectionVariables.set('newDoctorEmail','newdoc'+Date.now()+'@clinic.com');`,
        path: `/doctor/create?${T('adminToken')}&name=Dr Vikram Shah&email={{newDoctorEmail}}&password={{password}}&specialization=Cardiologist`,
        after: [save('newDoctorId', 'data.id')] }),
      req({ name: 'Update doctor', method: 'PUT', path: `/doctor/update/{{newDoctorId}}?${T('adminToken')}&specialization=Cardiology` }),
      req({ name: 'Update patient', method: 'PUT', path: `/patient/update/{{patientId}}?${T('adminToken')}&name=Rahul Verma Updated` }),
      req({ name: 'Deactivate patient 2', method: 'PUT', path: `/user/update/{{patient2Id}}?${T('adminToken')}&is_active=false` }),
      req({ name: 'Deactivated patient locked out', path: `/me?${T('patient2Token')}`, expect: 401 }),
      req({ name: 'Book for a patient', method: 'POST', expect: 201,
        path: `/appointment/book?${T('adminToken')}&patient_id={{patientId}}&doctor_id={{newDoctorId}}&appointment_date={{apptDate}}&reason=Follow up`, after: [save('adminApptId', 'data.id')] }),
      req({ name: 'Reschedule appointment', method: 'PUT', path: `/appointment/update/{{adminApptId}}?${T('adminToken')}&appointment_date={{apptDate2}}` }),
      req({ name: 'All appointments', path: `/appointment/list?${T('adminToken')}` }),
      req({ name: 'Delete appointment', method: 'DELETE', path: `/appointment/delete/{{adminApptId}}?${T('adminToken')}` }),
      req({ name: 'Delete doctor', method: 'DELETE', path: `/doctor/delete/{{newDoctorId}}?${T('adminToken')}` }),
      req({ name: 'Delete patient', method: 'DELETE', path: `/patient/delete/{{patientId}}?${T('adminToken')}` }),
    ]),
    folder('7. Validation & security', [
      req({ name: 'Bad email + weak password', method: 'POST', path: '/register?name=A&email=nope&password=123', expect: 400 }),
      req({ name: 'Register as admin', method: 'POST', path: '/register?name=Evil One&email=evil@x.com&password=Password1&role=admin', expect: 400 }),
      req({ name: 'Wrong password', method: 'POST', path: '/login?email={{adminEmail}}&password=WrongPass1', expect: 401 }),
      req({ name: 'No token', path: '/appointment/list', expect: 401 }),
      req({ name: 'Fake token', path: '/appointment/list?token=abc.def.ghi', expect: 401 }),
    ]),
  ],
};
const quickOut = path.join(path.dirname(out), 'Clinic-Queue-Quick-URLs.postman_collection.json');
fs.writeFileSync(quickOut, JSON.stringify(quick, null, 2));
console.log(`Wrote ${quickOut}`);
