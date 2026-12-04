const leadService = require('../services/leadService');
const timelineQueryService = require('../services/timelineQueryService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');

const createLead = asyncHandler(async (req, res) => {
  const lead = await leadService.createLead(req.body, req.user);
  return ApiResponse.created(res, 'Lead created successfully', lead);
});

const getLeads = asyncHandler(async (req, res) => {
  const { items, pagination } = await leadService.getLeads(req.query, req.user);
  return ApiResponse.ok(res, 'Leads fetched successfully', items, { pagination });
});

const getLeadById = asyncHandler(async (req, res) => {
  const lead = await leadService.getLeadById(req.params.id, req.user);
  return ApiResponse.ok(res, 'Lead fetched successfully', lead);
});

const updateLead = asyncHandler(async (req, res) => {
  const lead = await leadService.updateLead(req.params.id, req.body, req.user);
  return ApiResponse.ok(res, 'Lead updated successfully', lead);
});

const updateLeadStatus = asyncHandler(async (req, res) => {
  const lead = await leadService.updateLeadStatus(
    req.params.id,
    req.body.status,
    req.user
  );
  return ApiResponse.ok(res, 'Lead status updated successfully', lead);
});

const assignLead = asyncHandler(async (req, res) => {
  const lead = await leadService.assignLead(
    req.params.id,
    req.body.assignedTo,
    req.user
  );
  return ApiResponse.ok(res, 'Lead assigned successfully', lead);
});

const convertLead = asyncHandler(async (req, res) => {
  const result = await leadService.convertLead(req.params.id, req.body, req.user);
  return ApiResponse.created(res, 'Lead converted to customer and deal successfully', result);
});

const getLeadTimeline = asyncHandler(async (req, res) => {
  const { items, pagination } = await timelineQueryService.getEntityTimeline(
    'Lead',
    req.params.id,
    req.query,
    req.user
  );
  return ApiResponse.ok(res, 'Lead timeline fetched successfully', items, { pagination });
});

const deleteLead = asyncHandler(async (req, res) => {
  await leadService.deleteLead(req.params.id, req.user);
  return ApiResponse.ok(res, 'Lead deleted successfully', null);
});

module.exports = {
  createLead,
  getLeads,
  getLeadById,
  updateLead,
  updateLeadStatus,
  assignLead,
  convertLead,
  getLeadTimeline,
  deleteLead,
};
