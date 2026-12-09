import { Router } from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import * as appointments from '../services/appointmentService.js';

const router = Router();
router.use(authenticate, authorize('admin'));

router.get('/stats', async (req, res) => {
  res.json({ success: true, data: await appointments.stats() });
});

export default router;
