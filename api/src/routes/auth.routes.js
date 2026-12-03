import { Router } from 'express';
import { postLogin, getMe } from '../controllers/auth.controller.js';
import { auth } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import { loginLimiter } from '../middlewares/rateLimit.js';
import { loginSchema } from '../validators/auth.validator.js';

const router = Router();

router.post('/login', loginLimiter, validate({ body: loginSchema }), postLogin);
router.get('/me', auth, getMe);

export default router;
