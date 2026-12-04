const mongoose = require('mongoose');
const { Lead, Customer, Deal, User } = require('../models');
const {
  ROLES,
  LEAD_STATUS_TRANSITIONS,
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
  buildLeadScopeFilter,
  assertLeadAccess,
  validateAssignableExecutive,
} = require('./rbacService');
const { recordTimelineEvent } = require('./timelineService');
const { getOrCreateConfig } = require('./configService');

const LEAD_SORT_FIELDS = [
  'name',
  'email',
  'company',
  'source',
  'status',
  'priority',
  'createdAt',
  'updatedAt',
];

const parseMultiValue = (value) =>
  String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const createLead = async (payload, actingUser) => {
  const config = await getOrCreateConfig();
  const source = payload.source || 'Website';
  if (
    config.enabledLeadSources &&
    config.enabledLeadSources.length > 0 &&
    !config.enabledLeadSources.includes(source)
  ) {
    throw ApiError.badRequest(
      `Lead source '${source}' is disabled in CRM configuration`
    );
  }

  let assignedTo = null;
  let assignedBy = null;
  let assignedAt = null;
  let assigneeDoc = null;

  if (actingUser.role === ROLES.SALES_EXECUTIVE) {
    if (payload.assignedTo && payload.assignedTo.toString() !== actingUser._id.toString()) {
      throw ApiError.forbidden('Sales Executives cannot assign leads to other users');
    }
    assignedTo = actingUser._id;
    assignedBy = actingUser._id;
    assignedAt = new Date();
    assigneeDoc = actingUser;
  } else if (payload.assignedTo) {
    assigneeDoc = await validateAssignableExecutive(payload.assignedTo, actingUser);
    assignedTo = assigneeDoc._id;
    assignedBy = actingUser._id;
    assignedAt = new Date();
  }

  const lead = await Lead.create({
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    company: payload.company || '',
    source,
    status: payload.status || 'New',
    priority: payload.priority || config.defaultLeadPriority || 'Medium',
    assignedTo,
    assignedBy,
    assignedAt,
    description: payload.description || '',
    createdBy: actingUser._id,
  });

  await recordTimelineEvent({
    action: 'LEAD_CREATED',
    entityType: 'Lead',
    entityId: lead._id,
    relatedLead: lead._id,
    performedBy: actingUser._id,
    newValue: {
      name: lead.name,
      email: lead.email,
      status: lead.status,
      priority: lead.priority,
      source: lead.source,
    },
    description: `Lead '${lead.name}' created by ${actingUser.name}`,
  });

  if (assignedTo && assigneeDoc) {
    await recordTimelineEvent({
      action: 'LEAD_ASSIGNED',
      entityType: 'Lead',
      entityId: lead._id,
      relatedLead: lead._id,
      performedBy: actingUser._id,
      previousValue: null,
      newValue: { userId: assigneeDoc._id, name: assigneeDoc.name },
      description: `Lead assigned to ${assigneeDoc.name}`,
    });
  }

  return lead.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'createdBy', select: 'name email role' },
  ]);
};

const getLeads = async (query, actingUser) => {
  const scopeFilter = await buildLeadScopeFilter(actingUser);
  const conditions = [];

  if (Object.keys(scopeFilter).length > 0) {
    conditions.push(scopeFilter);
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    conditions.push({
      $or: [
        { name: regex },
        { email: regex },
        { phone: regex },
        { company: regex },
      ],
    });
  }

  if (query.status) {
    const statuses = parseMultiValue(query.status);
    conditions.push({ status: statuses.length > 1 ? { $in: statuses } : statuses[0] });
  }

  if (query.priority) {
    const priorities = parseMultiValue(query.priority);
    conditions.push({ priority: priorities.length > 1 ? { $in: priorities } : priorities[0] });
  }

  if (query.source) {
    const sources = parseMultiValue(query.source);
    conditions.push({ source: sources.length > 1 ? { $in: sources } : sources[0] });
  }

  if (query.assignedTo) {
    conditions.push({ assignedTo: query.assignedTo });
  }

  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);
  if (dateRange) {
    conditions.push({ createdAt: dateRange });
  }

  const filter = conditions.length > 0 ? { $and: conditions } : {};
  const { page, limit, skip } = buildPagination(query);
  const sort = buildSort(query, LEAD_SORT_FIELDS, { createdAt: -1 });

  const [items, total] = await Promise.all([
    Lead.find(filter)
      .populate('assignedTo', 'name email role')
      .populate('createdBy', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Lead.countDocuments(filter),
  ]);

  return formatPaginatedResult({ items, total, page, limit });
};

const getLeadById = async (leadId, actingUser) => {
  const lead = await Lead.findById(leadId)
    .populate('assignedTo', 'name email role manager')
    .populate('assignedBy', 'name email role')
    .populate('createdBy', 'name email role')
    .populate('convertedCustomer', 'name email status')
    .populate('convertedDeal', 'dealName stage dealValue');

  if (!lead) {
    throw ApiError.notFound('Lead not found');
  }

  await assertLeadAccess(actingUser, lead);
  return lead;
};

const updateLead = async (leadId, updates, actingUser) => {
  const lead = await Lead.findById(leadId);
  if (!lead) {
    throw ApiError.notFound('Lead not found');
  }

  await assertLeadAccess(actingUser, lead);

  if (lead.status === 'Converted') {
    throw ApiError.badRequest('Converted leads cannot be modified');
  }

  if (updates.source) {
    const config = await getOrCreateConfig();
    if (
      config.enabledLeadSources &&
      config.enabledLeadSources.length > 0 &&
      !config.enabledLeadSources.includes(updates.source)
    ) {
      throw ApiError.badRequest(
        `Lead source '${updates.source}' is disabled in CRM configuration`
      );
    }
  }

  const previousPriority = lead.priority;
  const changedFields = {};

  for (const field of ['name', 'email', 'phone', 'company', 'source', 'priority', 'description']) {
    if (updates[field] !== undefined && updates[field] !== lead[field]) {
      changedFields[field] = { from: lead[field], to: updates[field] };
      lead[field] = updates[field];
    }
  }

  if (Object.keys(changedFields).length === 0) {
    return lead.populate('assignedTo', 'name email role');
  }

  lead.updatedBy = actingUser._id;
  await lead.save();

  if (changedFields.priority) {
    await recordTimelineEvent({
      action: 'LEAD_PRIORITY_CHANGED',
      entityType: 'Lead',
      entityId: lead._id,
      relatedLead: lead._id,
      performedBy: actingUser._id,
      previousValue: previousPriority,
      newValue: lead.priority,
      description: `Lead priority changed from ${previousPriority} to ${lead.priority}`,
    });
    delete changedFields.priority;
  }

  if (Object.keys(changedFields).length > 0) {
    await recordTimelineEvent({
      action: 'LEAD_UPDATED',
      entityType: 'Lead',
      entityId: lead._id,
      relatedLead: lead._id,
      performedBy: actingUser._id,
      previousValue: Object.fromEntries(
        Object.entries(changedFields).map(([k, v]) => [k, v.from])
      ),
      newValue: Object.fromEntries(
        Object.entries(changedFields).map(([k, v]) => [k, v.to])
      ),
      description: `Lead details updated by ${actingUser.name}`,
    });
  }

  return lead.populate('assignedTo', 'name email role');
};

const updateLeadStatus = async (leadId, newStatus, actingUser) => {
  const lead = await Lead.findById(leadId);
  if (!lead) {
    throw ApiError.notFound('Lead not found');
  }

  await assertLeadAccess(actingUser, lead);

  if (lead.status === 'Converted') {
    throw ApiError.badRequest('Converted lead status cannot be changed');
  }

  if (lead.status === newStatus) {
    throw ApiError.badRequest(`Lead is already in '${newStatus}' status`);
  }

  const allowedNext = LEAD_STATUS_TRANSITIONS[lead.status] || [];
  if (!allowedNext.includes(newStatus)) {
    throw ApiError.badRequest(
      `Cannot transition lead status from '${lead.status}' to '${newStatus}'`
    );
  }

  const previousStatus = lead.status;
  lead.status = newStatus;
  lead.updatedBy = actingUser._id;
  await lead.save();

  await recordTimelineEvent({
    action: 'LEAD_STATUS_CHANGED',
    entityType: 'Lead',
    entityId: lead._id,
    relatedLead: lead._id,
    performedBy: actingUser._id,
    previousValue: previousStatus,
    newValue: newStatus,
    description: `Lead status changed from ${previousStatus} to ${newStatus}`,
  });

  return lead.populate('assignedTo', 'name email role');
};

const assignLead = async (leadId, targetUserId, actingUser) => {
  if (actingUser.role !== ROLES.ADMIN && actingUser.role !== ROLES.SALES_MANAGER) {
    throw ApiError.forbidden('Only Admins and Sales Managers can assign leads');
  }

  const lead = await Lead.findById(leadId).populate('assignedTo', 'name email');
  if (!lead) {
    throw ApiError.notFound('Lead not found');
  }

  await assertLeadAccess(actingUser, lead);

  if (lead.status === 'Converted') {
    throw ApiError.badRequest('Cannot reassign a lead that has already been converted');
  }

  const assignee = await validateAssignableExecutive(targetUserId, actingUser);

  const currentAssignedId = lead.assignedTo?._id || lead.assignedTo;
  if (currentAssignedId && currentAssignedId.toString() === assignee._id.toString()) {
    throw ApiError.badRequest('Lead is already assigned to this user');
  }

  const previousAssignee = lead.assignedTo
    ? { userId: lead.assignedTo._id, name: lead.assignedTo.name }
    : null;

  lead.assignedTo = assignee._id;
  lead.assignedBy = actingUser._id;
  lead.assignedAt = new Date();
  lead.updatedBy = actingUser._id;
  await lead.save();

  await recordTimelineEvent({
    action: previousAssignee ? 'LEAD_REASSIGNED' : 'LEAD_ASSIGNED',
    entityType: 'Lead',
    entityId: lead._id,
    relatedLead: lead._id,
    performedBy: actingUser._id,
    previousValue: previousAssignee,
    newValue: { userId: assignee._id, name: assignee.name },
    description: previousAssignee
      ? `Lead reassigned from ${previousAssignee.name} to ${assignee.name}`
      : `Lead assigned to ${assignee.name}`,
  });

  return lead.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'assignedBy', select: 'name email role' },
  ]);
};

const convertLead = async (leadId, payload, actingUser) => {
  const lead = await Lead.findById(leadId);
  if (!lead) {
    throw ApiError.notFound('Lead not found');
  }

  await assertLeadAccess(actingUser, lead);

  if (lead.status === 'Converted' || lead.convertedCustomer || lead.convertedDeal) {
    throw ApiError.conflict('This lead has already been converted');
  }

  if (lead.status !== 'Qualified') {
    throw ApiError.badRequest(
      `Only 'Qualified' leads can be converted. Current status: '${lead.status}'`
    );
  }

  const config = await getOrCreateConfig();

  const expectedClosingDate = new Date(payload.expectedClosingDate);
  if (config.requireExpectedClosingDateInFuture) {
    const startOfToday = new Date();
    startOfToday.setUTCHours(0, 0, 0, 0);
    if (expectedClosingDate < startOfToday) {
      throw ApiError.badRequest('Expected closing date cannot be in the past');
    }
  }

  let ownerId = null;
  if (payload.assignedTo) {
    if (
      actingUser.role === ROLES.SALES_EXECUTIVE &&
      payload.assignedTo.toString() !== actingUser._id.toString()
    ) {
      throw ApiError.forbidden('Sales Executives cannot assign converted records to another user');
    }
    const assignee = await validateAssignableExecutive(payload.assignedTo, actingUser, {
      allowManagerSelf: true,
    });
    ownerId = assignee._id;
  } else if (lead.assignedTo) {
    const existingOwner = await User.findById(lead.assignedTo).select('isActive').lean();
    if (!existingOwner || !existingOwner.isActive) {
      throw ApiError.badRequest(
        'Lead assignee is inactive or missing. Provide an active assignedTo user during conversion.'
      );
    }
    ownerId = lead.assignedTo;
  } else if (actingUser.role === ROLES.SALES_EXECUTIVE) {
    ownerId = actingUser._id;
  } else {
    throw ApiError.badRequest(
      'Lead has no assigned sales executive. Assign the lead or provide assignedTo in payload.'
    );
  }

  const initialStage = payload.stage || 'Qualification';
  const stageProbMap = config.stageProbabilities || DEFAULT_STAGE_PROBABILITIES;
  const probability =
    payload.probability !== undefined
      ? payload.probability
      : stageProbMap[initialStage] ?? DEFAULT_STAGE_PROBABILITIES[initialStage];

  const customerEmail = (payload.email || lead.email).toLowerCase();
  const existingCustomer = await Customer.findOne({ email: customerEmail }).lean();
  if (existingCustomer) {
    throw ApiError.conflict(
      `A customer with email '${customerEmail}' already exists`
    );
  }

  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const freshLead = await Lead.findOne({
        _id: leadId,
        status: 'Qualified',
        convertedCustomer: null,
      }).session(session);

      if (!freshLead) {
        throw ApiError.conflict('Lead is no longer eligible for conversion');
      }

      const [customer] = await Customer.create(
        [
          {
            name: payload.customerName || freshLead.name,
            email: customerEmail,
            phone: payload.phone || freshLead.phone,
            company: payload.company !== undefined ? payload.company : freshLead.company,
            address: payload.address || {},
            originalLead: freshLead._id,
            assignedTo: ownerId,
            status: 'Active',
            notes: payload.notes || freshLead.description || '',
            createdBy: actingUser._id,
          },
        ],
        { session }
      );

      const [deal] = await Deal.create(
        [
          {
            dealName:
              payload.dealName ||
              `${freshLead.company || freshLead.name} - Sales Opportunity`,
            lead: freshLead._id,
            customer: customer._id,
            assignedTo: ownerId,
            dealValue: payload.dealValue,
            probability,
            expectedClosingDate,
            stage: initialStage,
            description: payload.description || freshLead.description || '',
            createdBy: actingUser._id,
          },
        ],
        { session }
      );

      freshLead.status = 'Converted';
      freshLead.convertedAt = new Date();
      freshLead.convertedCustomer = customer._id;
      freshLead.convertedDeal = deal._id;
      freshLead.updatedBy = actingUser._id;
      await freshLead.save({ session });

      await recordTimelineEvent(
        {
          action: 'LEAD_CONVERTED',
          entityType: 'Lead',
          entityId: freshLead._id,
          relatedLead: freshLead._id,
          relatedCustomer: customer._id,
          relatedDeal: deal._id,
          performedBy: actingUser._id,
          previousValue: 'Qualified',
          newValue: 'Converted',
          description: `Lead '${freshLead.name}' converted to Customer '${customer.name}' and Deal '${deal.dealName}'`,
        },
        session
      );

      await recordTimelineEvent(
        {
          action: 'CUSTOMER_CREATED',
          entityType: 'Customer',
          entityId: customer._id,
          relatedLead: freshLead._id,
          relatedCustomer: customer._id,
          relatedDeal: deal._id,
          performedBy: actingUser._id,
          newValue: {
            name: customer.name,
            email: customer.email,
            originalLead: freshLead._id,
          },
          description: `Customer '${customer.name}' created from Lead conversion`,
        },
        session
      );

      await recordTimelineEvent(
        {
          action: 'DEAL_CREATED',
          entityType: 'Deal',
          entityId: deal._id,
          relatedLead: freshLead._id,
          relatedCustomer: customer._id,
          relatedDeal: deal._id,
          performedBy: actingUser._id,
          newValue: {
            dealName: deal.dealName,
            dealValue: deal.dealValue,
            stage: deal.stage,
          },
          description: `Deal '${deal.dealName}' created from Lead conversion`,
        },
        session
      );

      result = {
        lead: freshLead,
        customer,
        deal,
      };
    });
  } finally {
    await session.endSession();
  }

  return result;
};

const deleteLead = async (leadId, actingUser) => {
  if (actingUser.role !== ROLES.ADMIN && actingUser.role !== ROLES.SALES_MANAGER) {
    throw ApiError.forbidden('Only Admins and Sales Managers can delete leads');
  }

  const lead = await Lead.findById(leadId);
  if (!lead) {
    throw ApiError.notFound('Lead not found');
  }

  await assertLeadAccess(actingUser, lead);

  if (lead.status === 'Converted' || lead.convertedCustomer || lead.convertedDeal) {
    throw ApiError.conflict(
      'Converted leads cannot be deleted to preserve Customer and Deal relationships'
    );
  }

  const linkedDeal = await Deal.exists({ lead: lead._id });
  if (linkedDeal) {
    throw ApiError.conflict('Cannot delete a lead referenced by existing deals');
  }

  await lead.deleteOne();
};

module.exports = {
  createLead,
  getLeads,
  getLeadById,
  updateLead,
  updateLeadStatus,
  assignLead,
  convertLead,
  deleteLead,
};
