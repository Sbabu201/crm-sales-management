const activityService = require('../services/activityService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const createActivity = asyncHandler(async (req, res) => {
  const activity = await activityService.createActivity(req.body, req.user);
  return ApiResponse.created(res, 'Activity created successfully', activity);
});

const getActivities = asyncHandler(async (req, res) => {
  const { items, pagination } = await activityService.getActivities(req.query, req.user);
  return ApiResponse.ok(res, 'Activities fetched successfully', items, { pagination });
});

const getActivityById = asyncHandler(async (req, res) => {
  const activity = await activityService.getActivityById(req.params.id, req.user);
  return ApiResponse.ok(res, 'Activity fetched successfully', activity);
});

const updateActivity = asyncHandler(async (req, res) => {
  const activity = await activityService.updateActivity(
    req.params.id,
    req.body,
    req.user
  );
  return ApiResponse.ok(res, 'Activity updated successfully', activity);
});

const markActivityCompleted = asyncHandler(async (req, res) => {
  const activity = await activityService.markActivityCompleted(req.params.id, req.user);
  return ApiResponse.ok(res, 'Activity marked as completed', activity);
});

const deleteActivity = asyncHandler(async (req, res) => {
  await activityService.deleteActivity(req.params.id, req.user);
  return ApiResponse.ok(res, 'Activity deleted successfully', null);
});

module.exports = {
  createActivity,
  getActivities,
  getActivityById,
  updateActivity,
  markActivityCompleted,
  deleteActivity,
};
