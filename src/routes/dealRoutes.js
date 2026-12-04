const express = require('express');
const dealController = require('../controllers/dealController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../config/constants');
const { idParamSchema } = require('../validators/common');
const {
  createDealSchema,
  updateDealSchema,
  updateDealStageSchema,
  assignDealSchema,
  listDealsQuerySchema,
} = require('../validators/dealValidator');
const { timelineQuerySchema } = require('../validators/configValidator');

const router = express.Router();

router.use(authenticate);

router
  .route('/')
  .post(validate({ body: createDealSchema }), dealController.createDeal)
  .get(validate({ query: listDealsQuerySchema }), dealController.getDeals);

router
  .route('/:id')
  .get(validate({ params: idParamSchema }), dealController.getDealById)
  .put(validate({ params: idParamSchema, body: updateDealSchema }), dealController.updateDeal)
  .patch(validate({ params: idParamSchema, body: updateDealSchema }), dealController.updateDeal)
  .delete(
    authorize(ROLES.ADMIN, ROLES.SALES_MANAGER),
    validate({ params: idParamSchema }),
    dealController.deleteDeal
  );

router.patch(
  '/:id/stage',
  validate({ params: idParamSchema, body: updateDealStageSchema }),
  dealController.updateDealStage
);

router.patch(
  '/:id/assign',
  authorize(ROLES.ADMIN, ROLES.SALES_MANAGER),
  validate({ params: idParamSchema, body: assignDealSchema }),
  dealController.assignDeal
);

router.get(
  '/:id/timeline',
  validate({ params: idParamSchema, query: timelineQuerySchema }),
  dealController.getDealTimeline
);

module.exports = router;
