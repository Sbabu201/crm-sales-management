const express = require('express');
const authController = require('../controllers/authController');
const { authenticate } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const validate = require('../middleware/validate');
const {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  logoutSchema,
  updateProfileSchema,
  changePasswordSchema,
} = require('../validators/authValidator');

const router = express.Router();

router.post(
  '/register',
  authLimiter,
  validate({ body: registerSchema }),
  authController.register
);

router.post(
  '/login',
  authLimiter,
  validate({ body: loginSchema }),
  authController.login
);

router.post(
  '/refresh-token',
  authLimiter,
  validate({ body: refreshTokenSchema }),
  authController.refreshToken
);

router.post(
  '/logout',
  authenticate,
  validate({ body: logoutSchema }),
  authController.logout
);

router.get('/me', authenticate, authController.getMe);

router.patch(
  '/me',
  authenticate,
  validate({ body: updateProfileSchema }),
  authController.updateMe
);

router.patch(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  authController.changePassword
);

module.exports = router;
