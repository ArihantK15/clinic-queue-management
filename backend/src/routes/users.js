import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { makeUserController } from '../controllers/userController.js';
import { idParam } from '../validators/common.js';
import { createUserSchema, updateUserSchema, listUsersQuery } from '../validators/user.js';

const router = Router();
const ctrl = makeUserController({ label: 'User' });

// admin-only management of every account (patients, doctors, other admins)
router.use(authenticate, authorize('admin'));

router.get('/', validate({ query: listUsersQuery }), ctrl.list);
router.get('/:id', validate({ params: idParam }), ctrl.get);
router.post('/', validate({ body: createUserSchema() }), ctrl.create);
router.put('/:id', validate({ params: idParam, body: updateUserSchema }), ctrl.update);
router.delete('/:id', validate({ params: idParam }), ctrl.remove);

export default router;
