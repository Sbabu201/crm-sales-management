const analyticsService = require('../services/analyticsService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const getDashboard = asyncHandler(async (req, res) => {
  const stats = await analyticsService.getDashboardStats(req.query, req.user);
  return ApiResponse.ok(res, 'Dashboard analytics fetched successfully', stats);
});

const getPipeline = asyncHandler(async (req, res) => {
  const pipeline = await analyticsService.getSalesPipeline(req.query, req.user);
  return ApiResponse.ok(res, 'Sales pipeline fetched successfully', pipeline);
});

const getTeamPerformance = asyncHandler(async (req, res) => {
  const performance = await analyticsService.getTeamPerformance(req.query, req.user);
  return ApiResponse.ok(res, 'Team performance fetched successfully', performance);
});

module.exports = {
  getDashboard,
  getPipeline,
  getTeamPerformance,
};
