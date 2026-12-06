import { Router } from 'express';
import AuthController from '../auth/controllers/AuthController.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

// Responses carry tokens and personal data: no browser or proxy may cache them.
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/register', AuthController.register);
router.post('/login', AuthController.login);
router.post('/refresh', AuthController.refresh);
router.post('/logout', AuthController.logout);
router.get('/me', authenticate, AuthController.me);

export default router;
