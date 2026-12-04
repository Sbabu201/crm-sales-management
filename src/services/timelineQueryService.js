const { Timeline, Lead, Customer, Deal, User } = require('../models');
const { ROLES } = require('../config/constants');
const ApiError = require('../utils/ApiError');
const {
  buildPagination,
  buildDateRangeFilter,
  formatPaginatedResult,
} = require('../utils/queryBuilder');
const {
  assertLeadAccess,
  assertOwnerAccess,
  getManagedTeamIds,
} = require('./rbacService');

const getEntityTimeline = async (entityType, entityId, query, actingUser) => {
  if (entityType === 'Lead') {
    const lead = await Lead.findById(entityId);
    if (!lead) throw ApiError.notFound('Lead not found');
    await assertLeadAccess(actingUser, lead);
  } else if (entityType === 'Customer') {
    const customer = await Customer.findById(entityId);
    if (!customer) throw ApiError.notFound('Customer not found');
    await assertOwnerAccess(actingUser, customer, 'assignedTo', 'customers');
  } else if (entityType === 'Deal') {
    const deal = await Deal.findById(entityId);
    if (!deal) throw ApiError.notFound('Deal not found');
    await assertOwnerAccess(actingUser, deal, 'assignedTo', 'deals');
  }

  const relationField =
    entityType === 'Lead'
      ? 'relatedLead'
      : entityType === 'Customer'
        ? 'relatedCustomer'
        : 'relatedDeal';

  const filter = {
    $or: [
      { entityType, entityId },
      { [relationField]: entityId },
    ],
  };

  if (query.action) {
    filter.action = query.action;
  }

  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  const { page, limit, skip } = buildPagination(query);

  const [items, total] = await Promise.all([
    Timeline.find(filter)
      .populate('performedBy', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Timeline.countDocuments(filter),
  ]);

  return formatPaginatedResult({ items, total, page, limit });
};

const getTimelineFeed = async (query, actingUser) => {
  const filter = {};

  if (actingUser.role === ROLES.SALES_EXECUTIVE) {
    const [leadIds, customerIds, dealIds] = await Promise.all([
      Lead.find({ assignedTo: actingUser._id }).distinct('_id'),
      Customer.find({ assignedTo: actingUser._id }).distinct('_id'),
      Deal.find({ assignedTo: actingUser._id }).distinct('_id'),
    ]);
    filter.$or = [
      { entityType: 'Lead', entityId: { $in: leadIds } },
      { entityType: 'Customer', entityId: { $in: customerIds } },
      { entityType: 'Deal', entityId: { $in: dealIds } },
      { performedBy: actingUser._id },
    ];
  } else if (actingUser.role === ROLES.SALES_MANAGER) {
    const [teamIds, otherManagerIds] = await Promise.all([
      getManagedTeamIds(actingUser._id),
      User.find({ role: ROLES.SALES_MANAGER, _id: { $ne: actingUser._id } }).distinct('_id'),
    ]);
    const [leadIds, customerIds, dealIds] = await Promise.all([
      Lead.find({
        $or: [
          { assignedTo: { $in: teamIds } },
          { assignedTo: null, createdBy: { $nin: otherManagerIds } },
        ],
      }).distinct('_id'),
      Customer.find({ assignedTo: { $in: teamIds } }).distinct('_id'),
      Deal.find({ assignedTo: { $in: teamIds } }).distinct('_id'),
    ]);
    filter.$or = [
      { entityType: 'Lead', entityId: { $in: leadIds } },
      { entityType: 'Customer', entityId: { $in: customerIds } },
      { entityType: 'Deal', entityId: { $in: dealIds } },
      { performedBy: { $in: teamIds } },
    ];
  }

  if (query.entityType) filter.entityType = query.entityType;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.action) filter.action = query.action;
  if (query.performedBy) filter.performedBy = query.performedBy;

  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  const { page, limit, skip } = buildPagination(query);

  const [items, total] = await Promise.all([
    Timeline.find(filter)
      .populate('performedBy', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Timeline.countDocuments(filter),
  ]);

  return formatPaginatedResult({ items, total, page, limit });
};

module.exports = {
  getEntityTimeline,
  getTimelineFeed,
};
