const express = require('express');
const systemController = require('../controllers/systemController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../config/constants');
const { updateConfigSchema } = require('../validators/configValidator');

const router = express.Router();

router.use(authenticate);

router
  .route('/')
  .get(systemController.getConfig)
  .put(authorize(ROLES.ADMIN), validate({ body: updateConfigSchema }), systemController.updateConfig)
  .patch(authorize(ROLES.ADMIN), validate({ body: updateConfigSchema }), systemController.updateConfig);

module.exports = router;
