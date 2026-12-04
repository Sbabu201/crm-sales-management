const express = require('express');
const leadController = require('../controllers/leadController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../config/constants');
const { idParamSchema } = require('../validators/common');
const {
  createLeadSchema,
  updateLeadSchema,
  updateLeadStatusSchema,
  assignLeadSchema,
  convertLeadSchema,
  listLeadsQuerySchema,
} = require('../validators/leadValidator');
const { timelineQuerySchema } = require('../validators/configValidator');

const router = express.Router();

router.use(authenticate);

router
  .route('/')
  .post(validate({ body: createLeadSchema }), leadController.createLead)
  .get(validate({ query: listLeadsQuerySchema }), leadController.getLeads);

router
  .route('/:id')
  .get(validate({ params: idParamSchema }), leadController.getLeadById)
  .put(validate({ params: idParamSchema, body: updateLeadSchema }), leadController.updateLead)
  .patch(validate({ params: idParamSchema, body: updateLeadSchema }), leadController.updateLead)
  .delete(
    authorize(ROLES.ADMIN, ROLES.SALES_MANAGER),
    validate({ params: idParamSchema }),
    leadController.deleteLead
  );

router.patch(
  '/:id/status',
  validate({ params: idParamSchema, body: updateLeadStatusSchema }),
  leadController.updateLeadStatus
);

router.patch(
  '/:id/assign',
  authorize(ROLES.ADMIN, ROLES.SALES_MANAGER),
  validate({ params: idParamSchema, body: assignLeadSchema }),
  leadController.assignLead
);

router.post(
  '/:id/convert',
  validate({ params: idParamSchema, body: convertLeadSchema }),
  leadController.convertLead
);

router.get(
  '/:id/timeline',
  validate({ params: idParamSchema, query: timelineQuerySchema }),
  leadController.getLeadTimeline
);

module.exports = router;
