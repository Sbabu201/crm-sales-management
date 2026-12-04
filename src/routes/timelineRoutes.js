const express = require('express');
const systemController = require('../controllers/systemController');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { timelineQuerySchema } = require('../validators/configValidator');

const router = express.Router();

router.use(authenticate);

router.get(
  '/',
  validate({ query: timelineQuerySchema }),
  systemController.getTimelineFeed
);

module.exports = router;
