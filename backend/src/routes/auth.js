import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import { authLimiter as limiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import * as ctrl from '../controllers/authController.js';
import { registerSchema, loginSchema, updateProfileSchema, changePasswordSchema } from '../validators/user.js';

const router = Router();

router.post('/register', limiter, validate({ body: registerSchema }), ctrl.register);
router.post('/login', limiter, validate({ body: loginSchema }), ctrl.login);

router.get('/me', authenticate, ctrl.me);
router.put('/me', authenticate, validate({ body: updateProfileSchema }), ctrl.updateMe);
router.put('/me/password', authenticate, validate({ body: changePasswordSchema }), ctrl.changePassword);

export default router;
