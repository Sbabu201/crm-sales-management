const express = require('express');
const customerController = require('../controllers/customerController');
const { authenticate, authorize } = require('../middleware/auth');
const validate = require('../middleware/validate');
const { ROLES } = require('../config/constants');
const { idParamSchema } = require('../validators/common');
const {
  createCustomerSchema,
  updateCustomerSchema,
  listCustomersQuerySchema,
} = require('../validators/customerValidator');
const { timelineQuerySchema } = require('../validators/configValidator');

const router = express.Router();

router.use(authenticate);

router
  .route('/')
  .post(validate({ body: createCustomerSchema }), customerController.createCustomer)
  .get(validate({ query: listCustomersQuerySchema }), customerController.getCustomers);

router
  .route('/:id')
  .get(validate({ params: idParamSchema }), customerController.getCustomerById)
  .put(
    validate({ params: idParamSchema, body: updateCustomerSchema }),
    customerController.updateCustomer
  )
  .patch(
    validate({ params: idParamSchema, body: updateCustomerSchema }),
    customerController.updateCustomer
  )
  .delete(
    authorize(ROLES.ADMIN, ROLES.SALES_MANAGER),
    validate({ params: idParamSchema }),
    customerController.deleteCustomer
  );

router.get(
  '/:id/timeline',
  validate({ params: idParamSchema, query: timelineQuerySchema }),
  customerController.getCustomerTimeline
);

module.exports = router;
