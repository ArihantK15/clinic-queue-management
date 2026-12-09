import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { makeUserController } from '../controllers/userController.js';
import { idParam } from '../validators/common.js';
import { createUserSchema, updateUserSchema, listUsersQuery } from '../validators/user.js';

const router = Router();
const ctrl = makeUserController({ role: 'doctor', label: 'Doctor' });

router.use(authenticate);

// any logged-in user can browse doctors (patients need this to book)
router.get('/', validate({ query: listUsersQuery }), ctrl.list);
router.get('/:id', validate({ params: idParam }), ctrl.get);

// only admins manage doctors
router.post('/', authorize('admin'), validate({ body: createUserSchema('doctor') }), ctrl.create);
router.put('/:id', authorize('admin'), validate({ params: idParam, body: updateUserSchema }), ctrl.update);
router.delete('/:id', authorize('admin'), validate({ params: idParam }), ctrl.remove);

export default router;
