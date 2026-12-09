import { Router } from 'express';
import { authenticate, requireStaff, requireSuperAdmin } from '../middleware/auth.js';
import PermissionController from '../staff/controllers/PermissionController.js';
import CustomerController from '../user/controllers/CustomerController.js';

const router = Router();

// Applied to the whole router, so a route added here later is protected by default.
router.use(authenticate, requireStaff);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/customers', CustomerController.list);
router.get('/customers/:id', CustomerController.getOne);
router.patch('/customers/:id', CustomerController.update);

// Super admin only.
router.get('/permissions', requireSuperAdmin, PermissionController.list);

export default router;
