const timelineQueryService = require('../services/timelineQueryService');
const configService = require('../services/configService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const getTimelineFeed = asyncHandler(async (req, res) => {
  const { items, pagination } = await timelineQueryService.getTimelineFeed(
    req.query,
    req.user
  );
  return ApiResponse.ok(res, 'Timeline fetched successfully', items, { pagination });
});

const getConfig = asyncHandler(async (req, res) => {
  const config = await configService.getOrCreateConfig();
  return ApiResponse.ok(res, 'CRM configuration fetched successfully', config);
});

const updateConfig = asyncHandler(async (req, res) => {
  const config = await configService.updateConfig(req.body, req.user);
  return ApiResponse.ok(res, 'CRM configuration updated successfully', config);
});

module.exports = {
  getTimelineFeed,
  getConfig,
  updateConfig,
};
