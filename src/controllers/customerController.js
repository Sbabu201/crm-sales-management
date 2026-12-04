const customerService = require('../services/customerService');
const timelineQueryService = require('../services/timelineQueryService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const createCustomer = asyncHandler(async (req, res) => {
  const customer = await customerService.createCustomer(req.body, req.user);
  return ApiResponse.created(res, 'Customer created successfully', customer);
});

const getCustomers = asyncHandler(async (req, res) => {
  const { items, pagination } = await customerService.getCustomers(req.query, req.user);
  return ApiResponse.ok(res, 'Customers fetched successfully', items, { pagination });
});

const getCustomerById = asyncHandler(async (req, res) => {
  const customer = await customerService.getCustomerById(req.params.id, req.user);
  return ApiResponse.ok(res, 'Customer fetched successfully', customer);
});

const updateCustomer = asyncHandler(async (req, res) => {
  const customer = await customerService.updateCustomer(
    req.params.id,
    req.body,
    req.user
  );
  return ApiResponse.ok(res, 'Customer updated successfully', customer);
});

const getCustomerTimeline = asyncHandler(async (req, res) => {
  const { items, pagination } = await timelineQueryService.getEntityTimeline(
    'Customer',
    req.params.id,
    req.query,
    req.user
  );
  return ApiResponse.ok(res, 'Customer timeline fetched successfully', items, { pagination });
});

const deleteCustomer = asyncHandler(async (req, res) => {
  await customerService.deleteCustomer(req.params.id, req.user);
  return ApiResponse.ok(res, 'Customer deleted successfully', null);
});

module.exports = {
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  getCustomerTimeline,
  deleteCustomer,
};
