import { Router } from 'express';
import {
  authenticate,
  requirePermission,
  requireStaff,
  requireSuperAdmin,
} from '../middleware/auth.js';
import AdminController from '../staff/controllers/AdminController.js';
import JobController from '../staff/controllers/JobController.js';
import PermissionController from '../staff/controllers/PermissionController.js';
import CustomerController from '../user/controllers/CustomerController.js';

const router = Router();

// Applied to the whole router, so a route added here later is protected by default.
router.use(authenticate, requireStaff);
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/customers', requirePermission('customers:read'), CustomerController.list);
router.get('/customers/:id', requirePermission('customers:read'), CustomerController.getOne);
router.patch('/customers/:id', requirePermission('customers:write'), CustomerController.update);

// Super admin only.
router.get('/permissions', requireSuperAdmin, PermissionController.list);
router.get('/jobs', requireSuperAdmin, JobController.list);
router.post('/jobs', requireSuperAdmin, JobController.create);
router.get('/jobs/:id', requireSuperAdmin, JobController.getOne);
router.patch('/jobs/:id', requireSuperAdmin, JobController.update);
router.delete('/jobs/:id', requireSuperAdmin, JobController.remove);
router.get('/admins', requireSuperAdmin, AdminController.list);
router.post('/admins', requireSuperAdmin, AdminController.create);
router.get('/admins/:id', requireSuperAdmin, AdminController.getOne);
router.delete('/admins/:id', requireSuperAdmin, AdminController.remove);
router.patch('/admins/:id/jobs', requireSuperAdmin, AdminController.replaceJobs);
router.post('/admins/:id/deactivate', requireSuperAdmin, AdminController.deactivate);
router.post('/admins/:id/reactivate', requireSuperAdmin, AdminController.reactivate);
router.post('/admins/:id/reset-key', requireSuperAdmin, AdminController.resetKey);

export default router;
