import { Router } from 'express';
import AuthController from '../auth/controllers/AuthController.js';
import { authenticate } from '../middleware/auth.js';
import { activateLimiter, loginLimiter, registerLimiter } from '../middleware/rateLimit.js';

const router = Router();

// Responses carry tokens and personal data: no browser or proxy may cache them.
router.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.post('/register', registerLimiter, AuthController.register);
router.post('/login', loginLimiter, AuthController.login);
router.post('/admin/activate', activateLimiter, AuthController.activate);
router.post('/refresh', AuthController.refresh);
router.post('/logout', AuthController.logout);
router.get('/me', authenticate, AuthController.me);

export default router;
