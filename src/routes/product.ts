import { Router } from 'express';
import { authenticate, requireStaff } from '../middleware/auth.js';
import ProductController from '../product/controllers/ProductController.js';

const router = Router();

router.get('/', ProductController.list);
router.post('/', authenticate, requireStaff, ProductController.create);
router.get('/:id', ProductController.getOne);

export default router;
