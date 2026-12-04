const express = require('express');
const analyticsController = require('../controllers/analyticsController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../config/constants');
const { analyticsQuerySchema } = require('../validators/configValidator');

const router = express.Router();

router.use(authenticate);

router.get(
  '/dashboard',
  validate({ query: analyticsQuerySchema }),
  analyticsController.getDashboard
);

router.get(
  '/pipeline',
  validate({ query: analyticsQuerySchema }),
  analyticsController.getPipeline
);

router.get(
  '/team-performance',
  authorize(ROLES.ADMIN, ROLES.SALES_MANAGER),
  validate({ query: analyticsQuerySchema }),
  analyticsController.getTeamPerformance
);

module.exports = router;
