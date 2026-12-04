const express = require('express');
const activityController = require('../controllers/activityController');
const { authenticate } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { idParamSchema } = require('../validators/common');
const {
  createActivitySchema,
  updateActivitySchema,
  listActivitiesQuerySchema,
} = require('../validators/activityValidator');

const router = express.Router();

router.use(authenticate);

router
  .route('/')
  .post(validate({ body: createActivitySchema }), activityController.createActivity)
  .get(validate({ query: listActivitiesQuerySchema }), activityController.getActivities);

router
  .route('/:id')
  .get(validate({ params: idParamSchema }), activityController.getActivityById)
  .put(
    validate({ params: idParamSchema, body: updateActivitySchema }),
    activityController.updateActivity
  )
  .patch(
    validate({ params: idParamSchema, body: updateActivitySchema }),
    activityController.updateActivity
  )
  .delete(validate({ params: idParamSchema }), activityController.deleteActivity);

router.patch(
  '/:id/complete',
  validate({ params: idParamSchema }),
  activityController.markActivityCompleted
);

module.exports = router;
