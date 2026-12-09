import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import * as auth from '../controllers/authController.js';
import * as appt from '../controllers/appointmentController.js';
import { makeUserController } from '../controllers/userController.js';
import * as appointments from '../services/appointmentService.js';
import { idParam } from '../validators/common.js';
import {
  registerSchema, loginSchema, updateProfileSchema, changePasswordSchema,
  createUserSchema, updateUserSchema, listUsersQuery,
} from '../validators/user.js';
import {
  createAppointmentSchema, updateStatusSchema, updateAppointmentSchema,
  listAppointmentsQuery, queueQuery,
} from '../validators/appointment.js';

/**
 * Short, readable URLs for demos / manual testing (e.g. in Postman) with NO JSON needed:
 * every field can be a query parameter. Same controllers, validators and role rules as /api.
 */
const r = Router();
const withId = validate({ params: idParam });

r.get('/', (req, res) =>
  res.json({
    success: true,
    name: 'Clinic Queue Management: quick URLs (no JSON needed, pass fields as ?query=params)',
    auth: ['POST /register', 'POST /login', 'GET /me', 'PUT /me/update', 'PUT /me/password'],
    user_admin: ['GET /user/list', 'GET /user/get/:id', 'POST /user/create', 'PUT /user/update/:id', 'DELETE /user/delete/:id'],
    doctor: ['GET /doctor/list', 'GET /doctor/get/:id', 'POST /doctor/create', 'PUT /doctor/update/:id', 'DELETE /doctor/delete/:id'],
    patient: ['GET /patient/list', 'GET /patient/get/:id', 'POST /patient/create', 'PUT /patient/update/:id', 'DELETE /patient/delete/:id'],
    appointment: [
      'POST /appointment/book', 'GET /appointment/list', 'GET /appointment/get/:id', 'GET /appointment/queue',
      'PUT /appointment/cancel/:id', 'PUT /appointment/start/:id', 'PUT /appointment/complete/:id',
      'PUT /appointment/status/:id', 'PUT /appointment/update/:id', 'DELETE /appointment/delete/:id',
    ],
    admin: ['GET /admin/stats'],
    note: 'Send the JWT as Authorization: Bearer <token> or as ?token=<token>',
  }),
);

// ---- auth
r.post('/register', authLimiter, validate({ body: registerSchema }), auth.register);
r.post('/login', authLimiter, validate({ body: loginSchema }), auth.login);
r.get('/me', authenticate, auth.me);
r.put('/me/update', authenticate, validate({ body: updateProfileSchema }), auth.updateMe);
r.put('/me/password', authenticate, validate({ body: changePasswordSchema }), auth.changePassword);

// ---- users / doctors / patients
function userResource(base, role, label, readRoles) {
  const c = makeUserController({ role, label });
  r.get(`/${base}/list`, authenticate, authorize(...readRoles), validate({ query: listUsersQuery }), c.list);
  r.get(`/${base}/get/:id`, authenticate, authorize(...readRoles), withId, c.get);
  r.post(`/${base}/create`, authenticate, authorize('admin'), validate({ body: createUserSchema(role) }), c.create);
  r.put(`/${base}/update/:id`, authenticate, authorize('admin'), validate({ params: idParam, body: updateUserSchema }), c.update);
  r.delete(`/${base}/delete/:id`, authenticate, authorize('admin'), withId, c.remove);
}
userResource('user', undefined, 'User', ['admin']);
userResource('doctor', 'doctor', 'Doctor', ['patient', 'doctor', 'admin']);
userResource('patient', 'patient', 'Patient', ['doctor', 'admin']);

// ---- appointments
r.post('/appointment/book', authenticate, authorize('patient', 'admin'), validate({ body: createAppointmentSchema }), appt.create);
r.get('/appointment/list', authenticate, validate({ query: listAppointmentsQuery }), appt.list);
r.get('/appointment/queue', authenticate, validate({ query: queueQuery }), appt.queue);
r.get('/appointment/get/:id', authenticate, withId, appt.get);

// one-click status changes: nothing to type except the id
for (const [verb, status] of [['cancel', 'cancelled'], ['start', 'in_progress'], ['complete', 'completed']]) {
  r.put(`/appointment/${verb}/:id`, authenticate, withId, (req, res, next) => {
    req.valid.body = { status };
    next();
  }, appt.updateStatus);
}
r.put('/appointment/status/:id', authenticate, validate({ params: idParam, body: updateStatusSchema }), appt.updateStatus);
r.put('/appointment/update/:id', authenticate, authorize('patient', 'admin'), validate({ params: idParam, body: updateAppointmentSchema }), appt.update);
r.delete('/appointment/delete/:id', authenticate, authorize('doctor', 'admin'), withId, appt.remove);

// ---- admin
r.get('/admin/stats', authenticate, authorize('admin'), async (req, res) => {
  res.json({ success: true, data: await appointments.stats() });
});

export default r;
