const express = require('express');
const userController = require('../controllers/userController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../config/constants');
const { idParamSchema } = require('../validators/common');
const {
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  listUsersQuerySchema,
} = require('../validators/userValidator');

const router = express.Router();

router.use(authenticate);

// Team directory for managers (and admin) to discover assignable sales executives
router.get(
  '/team',
  authorize(ROLES.ADMIN, ROLES.SALES_MANAGER),
  userController.getTeamUsers
);

router.use(authorize(ROLES.ADMIN));

router
  .route('/')
  .post(validate({ body: createUserSchema }), userController.createUser)
  .get(validate({ query: listUsersQuerySchema }), userController.getUsers);

router
  .route('/:id')
  .get(validate({ params: idParamSchema }), userController.getUserById)
  .put(validate({ params: idParamSchema, body: updateUserSchema }), userController.updateUser)
  .patch(validate({ params: idParamSchema, body: updateUserSchema }), userController.updateUser)
  .delete(validate({ params: idParamSchema }), userController.deleteUser);

router.patch(
  '/:id/status',
  validate({ params: idParamSchema, body: updateUserStatusSchema }),
  userController.updateUserStatus
);

module.exports = router;
