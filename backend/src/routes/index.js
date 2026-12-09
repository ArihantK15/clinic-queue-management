import { Router } from 'express';
import auth from './auth.js';
import doctors from './doctors.js';
import patients from './patients.js';
import users from './users.js';
import appointments from './appointments.js';
import admin from './admin.js';

const router = Router();

router.get('/', (req, res) =>
  res.json({
    success: true,
    name: 'Clinic Queue Management API',
    version: '1.0.0',
    resources: ['/api/auth', '/api/doctors', '/api/patients', '/api/appointments', '/api/users', '/api/admin'],
  }),
);

router.use('/auth', auth);
router.use('/doctors', doctors);
router.use('/patients', patients);
router.use('/appointments', appointments);
router.use('/users', users);
router.use('/admin', admin);

export default router;
