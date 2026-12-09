import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { makeUserController } from '../controllers/userController.js';
import { idParam } from '../validators/common.js';
import { createUserSchema, updateUserSchema, listUsersQuery } from '../validators/user.js';

const router = Router();
const ctrl = makeUserController({ role: 'patient', label: 'Patient' });

router.use(authenticate);

// doctors may view patients (read only); admins have full control; patients have no access here
router.get('/', authorize('admin', 'doctor'), validate({ query: listUsersQuery }), ctrl.list);
router.get('/:id', authorize('admin', 'doctor'), validate({ params: idParam }), ctrl.get);

router.post('/', authorize('admin'), validate({ body: createUserSchema('patient') }), ctrl.create);
router.put('/:id', authorize('admin'), validate({ params: idParam, body: updateUserSchema }), ctrl.update);
router.delete('/:id', authorize('admin'), validate({ params: idParam }), ctrl.remove);

export default router;
