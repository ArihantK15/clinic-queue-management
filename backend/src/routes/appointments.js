import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import * as ctrl from '../controllers/appointmentController.js';
import { idParam } from '../validators/common.js';
import {
  createAppointmentSchema,
  updateStatusSchema,
  updateAppointmentSchema,
  listAppointmentsQuery,
  queueQuery,
} from '../validators/appointment.js';

const router = Router();
router.use(authenticate);

// book: patients for themselves, admins on behalf of a patient
router.post('/', authorize('patient', 'admin'), validate({ body: createAppointmentSchema }), ctrl.create);

// list is automatically scoped by role (patient: own, doctor: own, admin: all)
router.get('/', validate({ query: listAppointmentsQuery }), ctrl.list);

// must be declared before '/:id'
router.get('/queue', validate({ query: queueQuery }), ctrl.queue);

router.get('/:id', validate({ params: idParam }), ctrl.get);
router.patch('/:id/status', validate({ params: idParam, body: updateStatusSchema }), ctrl.updateStatus);
// owner (patient) or admin; the service enforces ownership and what a patient may change
router.put('/:id', authorize('patient', 'admin'), validate({ params: idParam, body: updateAppointmentSchema }), ctrl.update);

// patients cannot delete (they cancel via PATCH status); doctors only their own; admins any
router.delete('/:id', authorize('doctor', 'admin'), validate({ params: idParam }), ctrl.remove);

export default router;
