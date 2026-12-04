const dealService = require('../services/dealService');
const timelineQueryService = require('../services/timelineQueryService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const createDeal = asyncHandler(async (req, res) => {
  const deal = await dealService.createDeal(req.body, req.user);
  return ApiResponse.created(res, 'Deal created successfully', deal);
});

const getDeals = asyncHandler(async (req, res) => {
  const { items, pagination } = await dealService.getDeals(req.query, req.user);
  return ApiResponse.ok(res, 'Deals fetched successfully', items, { pagination });
});

const getDealById = asyncHandler(async (req, res) => {
  const deal = await dealService.getDealById(req.params.id, req.user);
  return ApiResponse.ok(res, 'Deal fetched successfully', deal);
});

const updateDeal = asyncHandler(async (req, res) => {
  const deal = await dealService.updateDeal(req.params.id, req.body, req.user);
  return ApiResponse.ok(res, 'Deal updated successfully', deal);
});

const updateDealStage = asyncHandler(async (req, res) => {
  const deal = await dealService.updateDealStage(req.params.id, req.body, req.user);
  return ApiResponse.ok(res, 'Deal stage updated successfully', deal);
});

const assignDeal = asyncHandler(async (req, res) => {
  const deal = await dealService.assignDeal(
    req.params.id,
    req.body.assignedTo,
    req.user
  );
  return ApiResponse.ok(res, 'Deal assigned successfully', deal);
});

const getDealTimeline = asyncHandler(async (req, res) => {
  const { items, pagination } = await timelineQueryService.getEntityTimeline(
    'Deal',
    req.params.id,
    req.query,
    req.user
  );
  return ApiResponse.ok(res, 'Deal timeline fetched successfully', items, { pagination });
});

const deleteDeal = asyncHandler(async (req, res) => {
  await dealService.deleteDeal(req.params.id, req.user);
  return ApiResponse.ok(res, 'Deal deleted successfully', null);
});

module.exports = {
  createDeal,
  getDeals,
  getDealById,
  updateDeal,
  updateDealStage,
  assignDeal,
  getDealTimeline,
  deleteDeal,
};
