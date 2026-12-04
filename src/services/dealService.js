const { Deal, Customer, Lead, User } = require('../models');
const {
  ROLES,
  ACTIVE_DEAL_STAGES,
  CLOSED_DEAL_STAGES,
  DEFAULT_STAGE_PROBABILITIES,
} = require('../config/constants');
const ApiError = require('../utils/ApiError');
const {
  escapeRegex,
  buildPagination,
  buildSort,
  buildDateRangeFilter,
  formatPaginatedResult,
} = require('../utils/queryBuilder');
const {
  buildOwnerScopeFilter,
  assertOwnerAccess,
  validateAssignableExecutive,
} = require('./rbacService');
const { recordTimelineEvent } = require('./timelineService');
const { getOrCreateConfig } = require('./configService');

const DEAL_SORT_FIELDS = [
  'dealName',
  'dealValue',
  'probability',
  'expectedRevenue',
  'expectedClosingDate',
  'stage',
  'createdAt',
  'updatedAt',
];

const parseMultiValue = (value) =>
  String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const assertFutureClosingDateIfRequired = (dateValue, config) => {
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) {
    throw ApiError.badRequest('Invalid expected closing date');
  }
  if (config.requireExpectedClosingDateInFuture) {
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);
    if (parsed < startOfToday) {
      throw ApiError.badRequest('Expected closing date cannot be in the past');
    }
  }
  return parsed;
};

const createDeal = async (payload, actingUser) => {
  const customer = await Customer.findById(payload.customer);
  if (!customer) {
    throw ApiError.notFound('Customer not found');
  }

  await assertOwnerAccess(actingUser, customer, 'assignedTo', 'customers');

  let leadId = payload.lead || customer.originalLead || null;
  if (payload.lead) {
    const lead = await Lead.findById(payload.lead).select('_id').lean();
    if (!lead) {
      throw ApiError.notFound('Referenced lead not found');
    }
    if (customer.originalLead && customer.originalLead.toString() !== payload.lead.toString()) {
      throw ApiError.badRequest('Provided lead does not match customer originalLead');
    }
    leadId = lead._id;
  }

  let assignedTo = null;
  let assigneeDoc = null;

  if (actingUser.role === ROLES.SALES_EXECUTIVE) {
    if (payload.assignedTo && payload.assignedTo.toString() !== actingUser._id.toString()) {
      throw ApiError.forbidden('Sales Executives cannot assign deals to other users');
    }
    assignedTo = actingUser._id;
    assigneeDoc = actingUser;
  } else if (payload.assignedTo) {
    assigneeDoc = await validateAssignableExecutive(payload.assignedTo, actingUser, {
      allowManagerSelf: true,
    });
    assignedTo = assigneeDoc._id;
  } else if (customer.assignedTo) {
    const existingOwner = await User.findById(customer.assignedTo).select('name isActive').lean();
    if (!existingOwner || !existingOwner.isActive) {
      throw ApiError.badRequest('Customer owner is inactive. Specify an active assignedTo user.');
    }
    assignedTo = customer.assignedTo;
    assigneeDoc = existingOwner;
  } else if (actingUser.role === ROLES.SALES_MANAGER) {
    assignedTo = actingUser._id;
    assigneeDoc = actingUser;
  } else {
    throw ApiError.badRequest('assignedTo is required when customer has no assigned user');
  }

  const config = await getOrCreateConfig();
  const stage = payload.stage || 'Qualification';
  const expectedClosingDate = assertFutureClosingDateIfRequired(
    payload.expectedClosingDate,
    config
  );

  if (stage === 'Lost' && (!payload.lostReason || payload.lostReason.trim().length < 3)) {
    throw ApiError.badRequest('A lostReason (minimum 3 characters) is required for Lost deals');
  }

  const stageProbMap = config.stageProbabilities || DEFAULT_STAGE_PROBABILITIES;
  let probability =
    payload.probability !== undefined
      ? payload.probability
      : stageProbMap[stage] ?? DEFAULT_STAGE_PROBABILITIES[stage];

  if (stage === 'Won') probability = 100;
  if (stage === 'Lost') probability = 0;

  const deal = await Deal.create({
    dealName: payload.dealName,
    lead: leadId,
    customer: customer._id,
    assignedTo,
    dealValue: payload.dealValue,
    probability,
    expectedClosingDate,
    actualClosingDate: CLOSED_DEAL_STAGES.includes(stage) ? new Date() : null,
    stage,
    lostReason: stage === 'Lost' ? payload.lostReason.trim() : null,
    wonNotes: stage === 'Won' ? payload.wonNotes || null : null,
    description: payload.description || '',
    createdBy: actingUser._id,
  });

  await recordTimelineEvent({
    action: 'DEAL_CREATED',
    entityType: 'Deal',
    entityId: deal._id,
    relatedDeal: deal._id,
    relatedCustomer: customer._id,
    relatedLead: leadId,
    performedBy: actingUser._id,
    newValue: {
      dealName: deal.dealName,
      dealValue: deal.dealValue,
      stage: deal.stage,
      probability: deal.probability,
      expectedRevenue: deal.expectedRevenue,
    },
    description: `Deal '${deal.dealName}' created by ${actingUser.name}`,
  });

  if (assigneeDoc) {
    await recordTimelineEvent({
      action: 'DEAL_ASSIGNED',
      entityType: 'Deal',
      entityId: deal._id,
      relatedDeal: deal._id,
      relatedCustomer: customer._id,
      relatedLead: leadId,
      performedBy: actingUser._id,
      newValue: { userId: assignedTo, name: assigneeDoc.name },
      description: `Deal assigned to ${assigneeDoc.name}`,
    });
  }

  return deal.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'customer', select: 'name email company status' },
    { path: 'lead', select: 'name email status' },
  ]);
};

const getDeals = async (query, actingUser) => {
  const scopeFilter = await buildOwnerScopeFilter(actingUser, 'assignedTo');
  const conditions = [];

  if (Object.keys(scopeFilter).length > 0) {
    conditions.push(scopeFilter);
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    conditions.push({
      $or: [{ dealName: regex }, { description: regex }],
    });
  }

  if (query.stage) {
    const stages = parseMultiValue(query.stage);
    conditions.push({ stage: stages.length > 1 ? { $in: stages } : stages[0] });
  }

  if (query.status) {
    if (query.status === 'open') {
      conditions.push({ stage: { $in: ACTIVE_DEAL_STAGES } });
    } else if (query.status === 'won') {
      conditions.push({ stage: 'Won' });
    } else if (query.status === 'lost') {
      conditions.push({ stage: 'Lost' });
    }
  }

  if (query.assignedTo) {
    conditions.push({ assignedTo: query.assignedTo });
  }

  if (query.customer) {
    conditions.push({ customer: query.customer });
  }

  if (query.minAmount !== undefined || query.maxAmount !== undefined) {
    const amountRange = {};
    if (query.minAmount !== undefined) amountRange.$gte = query.minAmount;
    if (query.maxAmount !== undefined) amountRange.$lte = query.maxAmount;
    conditions.push({ dealValue: amountRange });
  }

  const closingRange = buildDateRangeFilter(query.closingStartDate, query.closingEndDate);
  if (closingRange) {
    conditions.push({ expectedClosingDate: closingRange });
  }

  const createdRange = buildDateRangeFilter(query.startDate, query.endDate);
  if (createdRange) {
    conditions.push({ createdAt: createdRange });
  }

  const filter = conditions.length > 0 ? { $and: conditions } : {};
  const { page, limit, skip } = buildPagination(query);
  const sort = buildSort(query, DEAL_SORT_FIELDS, { createdAt: -1 });

  const [items, total] = await Promise.all([
    Deal.find(filter)
      .populate('assignedTo', 'name email role')
      .populate('customer', 'name email company status')
      .populate('lead', 'name email status')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Deal.countDocuments(filter),
  ]);

  return formatPaginatedResult({ items, total, page, limit });
};

const getDealById = async (dealId, actingUser) => {
  const deal = await Deal.findById(dealId)
    .populate('assignedTo', 'name email role manager')
    .populate('customer', 'name email phone company status')
    .populate('lead', 'name email status source')
    .populate('createdBy', 'name email role');

  if (!deal) {
    throw ApiError.notFound('Deal not found');
  }

  await assertOwnerAccess(actingUser, deal, 'assignedTo', 'deals');
  return deal;
};

const updateDeal = async (dealId, updates, actingUser) => {
  const deal = await Deal.findById(dealId);
  if (!deal) {
    throw ApiError.notFound('Deal not found');
  }

  await assertOwnerAccess(actingUser, deal, 'assignedTo', 'deals');

  if (CLOSED_DEAL_STAGES.includes(deal.stage)) {
    throw ApiError.badRequest(`Closed deals (${deal.stage}) cannot be modified`);
  }

  const config = await getOrCreateConfig();
  const changedFields = {};

  if (updates.expectedClosingDate !== undefined) {
    const newDate = assertFutureClosingDateIfRequired(updates.expectedClosingDate, config);
    if (newDate.getTime() !== new Date(deal.expectedClosingDate).getTime()) {
      changedFields.expectedClosingDate = {
        from: deal.expectedClosingDate,
        to: newDate,
      };
      deal.expectedClosingDate = newDate;
    }
  }

  for (const field of ['dealName', 'dealValue', 'probability', 'description', 'wonNotes']) {
    if (updates[field] !== undefined && updates[field] !== deal[field]) {
      changedFields[field] = { from: deal[field], to: updates[field] };
      deal[field] = updates[field];
    }
  }

  if (Object.keys(changedFields).length === 0) {
    return deal.populate([
      { path: 'assignedTo', select: 'name email role' },
      { path: 'customer', select: 'name email company' },
    ]);
  }

  deal.updatedBy = actingUser._id;
  await deal.save();

  await recordTimelineEvent({
    action: 'DEAL_UPDATED',
    entityType: 'Deal',
    entityId: deal._id,
    relatedDeal: deal._id,
    relatedCustomer: deal.customer,
    relatedLead: deal.lead || null,
    performedBy: actingUser._id,
    previousValue: Object.fromEntries(
      Object.entries(changedFields).map(([k, v]) => [k, v.from])
    ),
    newValue: Object.fromEntries(
      Object.entries(changedFields).map(([k, v]) => [k, v.to])
    ),
    description: `Deal '${deal.dealName}' updated by ${actingUser.name}`,
  });

  return deal.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'customer', select: 'name email company' },
  ]);
};

const updateDealStage = async (dealId, payload, actingUser) => {
  const deal = await Deal.findById(dealId);
  if (!deal) {
    throw ApiError.notFound('Deal not found');
  }

  await assertOwnerAccess(actingUser, deal, 'assignedTo', 'deals');

  const newStage = payload.stage;
  if (deal.stage === newStage) {
    throw ApiError.badRequest(`Deal is already in '${newStage}' stage`);
  }

  const config = await getOrCreateConfig();

  if (CLOSED_DEAL_STAGES.includes(deal.stage)) {
    const canAdminReopen =
      config.allowAdminReopenClosedDeals &&
      actingUser.role === ROLES.ADMIN &&
      ACTIVE_DEAL_STAGES.includes(newStage);

    if (!canAdminReopen) {
      throw ApiError.badRequest(
        `Closed deal in '${deal.stage}' stage cannot move to '${newStage}'`
      );
    }
  }

  const previousStage = deal.stage;

  if (newStage === 'Won') {
    const customer = await Customer.findById(deal.customer).select('status name').lean();
    if (!customer) {
      throw ApiError.badRequest('Deal must reference a valid customer to be marked Won');
    }
    if (!deal.dealValue || deal.dealValue <= 0 || !deal.expectedClosingDate) {
      throw ApiError.badRequest(
        'Deal must have a positive dealValue and expectedClosingDate before closing as Won'
      );
    }
    deal.stage = 'Won';
    deal.probability = 100;
    deal.actualClosingDate = new Date();
    deal.wonNotes = payload.wonNotes || deal.wonNotes || null;
    deal.lostReason = null;
  } else if (newStage === 'Lost') {
    if (!payload.lostReason || payload.lostReason.trim().length < 3) {
      throw ApiError.badRequest(
        'A lostReason (minimum 3 characters) is required when marking a deal as Lost'
      );
    }
    deal.stage = 'Lost';
    deal.probability = 0;
    deal.actualClosingDate = new Date();
    deal.lostReason = payload.lostReason.trim();
  } else {
    const stageProbMap = config.stageProbabilities || DEFAULT_STAGE_PROBABILITIES;
    deal.stage = newStage;
    deal.probability =
      payload.probability !== undefined
        ? payload.probability
        : stageProbMap[newStage] ?? DEFAULT_STAGE_PROBABILITIES[newStage];
    deal.actualClosingDate = null;
    deal.lostReason = null;
  }

  deal.updatedBy = actingUser._id;
  await deal.save();

  await recordTimelineEvent({
    action: 'DEAL_STAGE_CHANGED',
    entityType: 'Deal',
    entityId: deal._id,
    relatedDeal: deal._id,
    relatedCustomer: deal.customer,
    relatedLead: deal.lead || null,
    performedBy: actingUser._id,
    previousValue: previousStage,
    newValue: newStage,
    description: `Deal stage changed from ${previousStage} to ${newStage}`,
  });

  if (newStage === 'Won') {
    await recordTimelineEvent({
      action: 'DEAL_WON',
      entityType: 'Deal',
      entityId: deal._id,
      relatedDeal: deal._id,
      relatedCustomer: deal.customer,
      relatedLead: deal.lead || null,
      performedBy: actingUser._id,
      newValue: {
        dealValue: deal.dealValue,
        wonNotes: deal.wonNotes,
        actualClosingDate: deal.actualClosingDate,
      },
      description: `Deal '${deal.dealName}' closed as Won ($${deal.dealValue})`,
    });
  } else if (newStage === 'Lost') {
    await recordTimelineEvent({
      action: 'DEAL_LOST',
      entityType: 'Deal',
      entityId: deal._id,
      relatedDeal: deal._id,
      relatedCustomer: deal.customer,
      relatedLead: deal.lead || null,
      performedBy: actingUser._id,
      newValue: {
        lostReason: deal.lostReason,
        actualClosingDate: deal.actualClosingDate,
      },
      description: `Deal '${deal.dealName}' marked as Lost: ${deal.lostReason}`,
    });
  }

  return deal.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'customer', select: 'name email company' },
  ]);
};

const assignDeal = async (dealId, targetUserId, actingUser) => {
  if (actingUser.role !== ROLES.ADMIN && actingUser.role !== ROLES.SALES_MANAGER) {
    throw ApiError.forbidden('Only Admins and Sales Managers can assign or reassign deals');
  }

  const deal = await Deal.findById(dealId).populate('assignedTo', 'name email');
  if (!deal) {
    throw ApiError.notFound('Deal not found');
  }

  await assertOwnerAccess(actingUser, deal, 'assignedTo', 'deals');

  const assignee = await validateAssignableExecutive(targetUserId, actingUser, {
    allowManagerSelf: true,
  });

  const currentId = deal.assignedTo?._id || deal.assignedTo;
  if (currentId && currentId.toString() === assignee._id.toString()) {
    throw ApiError.badRequest('Deal is already assigned to this user');
  }

  const previousAssignee = deal.assignedTo
    ? { userId: deal.assignedTo._id, name: deal.assignedTo.name }
    : null;

  deal.assignedTo = assignee._id;
  deal.updatedBy = actingUser._id;
  await deal.save();

  await recordTimelineEvent({
    action: previousAssignee ? 'DEAL_REASSIGNED' : 'DEAL_ASSIGNED',
    entityType: 'Deal',
    entityId: deal._id,
    relatedDeal: deal._id,
    relatedCustomer: deal.customer,
    relatedLead: deal.lead || null,
    performedBy: actingUser._id,
    previousValue: previousAssignee,
    newValue: { userId: assignee._id, name: assignee.name },
    description: previousAssignee
      ? `Deal reassigned from ${previousAssignee.name} to ${assignee.name}`
      : `Deal assigned to ${assignee.name}`,
  });

  return deal.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'customer', select: 'name email company' },
  ]);
};

const deleteDeal = async (dealId, actingUser) => {
  if (actingUser.role !== ROLES.ADMIN && actingUser.role !== ROLES.SALES_MANAGER) {
    throw ApiError.forbidden('Only Admins and Sales Managers can delete deals');
  }

  const deal = await Deal.findById(dealId);
  if (!deal) {
    throw ApiError.notFound('Deal not found');
  }

  await assertOwnerAccess(actingUser, deal, 'assignedTo', 'deals');

  if (deal.stage === 'Won') {
    throw ApiError.conflict('Won deals cannot be deleted to preserve revenue history');
  }

  await deal.deleteOne();
};

module.exports = {
  createDeal,
  getDeals,
  getDealById,
  updateDeal,
  updateDealStage,
  assignDeal,
  deleteDeal,
};
