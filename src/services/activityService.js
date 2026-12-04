const { Activity, Lead, Customer, Deal, User } = require('../models');
const { ROLES } = require('../config/constants');
const ApiError = require('../utils/ApiError');
const {
  escapeRegex,
  buildPagination,
  buildSort,
  buildDateRangeFilter,
  formatPaginatedResult,
} = require('../utils/queryBuilder');
const {
  buildActivityScopeFilter,
  assertActivityAccess,
  assertLeadAccess,
  assertOwnerAccess,
  validateAssignableExecutive,
  getManagedTeamIds,
  isIdInList,
} = require('./rbacService');
const { recordTimelineEvent } = require('./timelineService');

const ACTIVITY_SORT_FIELDS = ['dueDate', 'type', 'status', 'title', 'createdAt', 'updatedAt'];

const parseMultiValue = (value) =>
  String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const normalizeActivity = (activityDoc) => {
  const obj = typeof activityDoc.toJSON === 'function' ? activityDoc.toJSON() : { ...activityDoc };
  if (obj.status !== 'Completed' && obj.dueDate && new Date(obj.dueDate) < new Date()) {
    obj.status = 'Overdue';
    obj.isOverdue = true;
  } else {
    obj.isOverdue = false;
  }
  return obj;
};

const validateAndResolveRelatedEntity = async ({ entityType, entityId }, actingUser) => {
  const refs = {
    relatedLead: null,
    relatedCustomer: null,
    relatedDeal: null,
  };

  if (entityType === 'Lead') {
    const lead = await Lead.findById(entityId);
    if (!lead) throw ApiError.notFound('Related Lead not found');
    await assertLeadAccess(actingUser, lead);
    refs.relatedLead = lead._id;
    return refs;
  }

  if (entityType === 'Customer') {
    const customer = await Customer.findById(entityId);
    if (!customer) throw ApiError.notFound('Related Customer not found');
    await assertOwnerAccess(actingUser, customer, 'assignedTo', 'customers');
    refs.relatedCustomer = customer._id;
    refs.relatedLead = customer.originalLead || null;
    return refs;
  }

  if (entityType === 'Deal') {
    const deal = await Deal.findById(entityId);
    if (!deal) throw ApiError.notFound('Related Deal not found');
    await assertOwnerAccess(actingUser, deal, 'assignedTo', 'deals');
    refs.relatedDeal = deal._id;
    refs.relatedCustomer = deal.customer || null;
    refs.relatedLead = deal.lead || null;
    return refs;
  }

  if (entityType === 'User') {
    const targetUser = await User.findById(entityId).select('manager');
    if (!targetUser) throw ApiError.notFound('Related User not found');
    if (actingUser.role === ROLES.SALES_EXECUTIVE && targetUser._id.toString() !== actingUser._id.toString()) {
      throw ApiError.forbidden('You cannot create user activities for another user');
    }
    if (actingUser.role === ROLES.SALES_MANAGER) {
      const teamIds = await getManagedTeamIds(actingUser._id);
      if (!isIdInList(targetUser._id, teamIds)) {
        throw ApiError.forbidden('Target user is outside your team');
      }
    }
    return refs;
  }

  throw ApiError.badRequest('Unsupported related entity type');
};

const createActivity = async (payload, actingUser) => {
  const refs = await validateAndResolveRelatedEntity(payload.relatedTo, actingUser);

  let assignedTo = actingUser._id;
  if (payload.assignedTo) {
    if (
      actingUser.role === ROLES.SALES_EXECUTIVE &&
      payload.assignedTo.toString() !== actingUser._id.toString()
    ) {
      throw ApiError.forbidden('Sales Executives cannot assign activities to other users');
    }
    if (payload.assignedTo.toString() !== actingUser._id.toString()) {
      const assignee = await validateAssignableExecutive(payload.assignedTo, actingUser, {
        allowManagerSelf: true,
      });
      assignedTo = assignee._id;
    }
  }

  const isInstantNote = payload.type === 'Note' && !payload.dueDate;
  const dueDate = payload.dueDate ? new Date(payload.dueDate) : new Date();

  const activity = await Activity.create({
    type: payload.type,
    title: payload.title,
    description: payload.description || '',
    assignedTo,
    dueDate,
    status: isInstantNote ? 'Completed' : 'Pending',
    completedAt: isInstantNote ? new Date() : null,
    completedBy: isInstantNote ? actingUser._id : null,
    relatedTo: payload.relatedTo,
    createdBy: actingUser._id,
  });

  let action = 'ACTIVITY_CREATED';
  if (payload.type === 'Note') action = 'NOTE_ADDED';
  else if (payload.type === 'Follow-up') action = 'FOLLOWUP_CREATED';

  await recordTimelineEvent({
    action,
    entityType: payload.relatedTo.entityType,
    entityId: payload.relatedTo.entityId,
    relatedLead: refs.relatedLead,
    relatedCustomer: refs.relatedCustomer,
    relatedDeal: refs.relatedDeal,
    performedBy: actingUser._id,
    newValue: {
      activityId: activity._id,
      type: activity.type,
      title: activity.title,
      dueDate: activity.dueDate,
    },
    description: `${activity.type} '${activity.title}' added by ${actingUser.name}`,
  });

  const populated = await activity.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'createdBy', select: 'name email role' },
  ]);

  return normalizeActivity(populated);
};

const getActivities = async (query, actingUser) => {
  const scopeFilter = await buildActivityScopeFilter(actingUser);
  const conditions = [];

  if (Object.keys(scopeFilter).length > 0) {
    conditions.push(scopeFilter);
  }

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    conditions.push({
      $or: [{ title: regex }, { description: regex }],
    });
  }

  if (query.type) {
    const types = parseMultiValue(query.type);
    conditions.push({ type: types.length > 1 ? { $in: types } : types[0] });
  }

  const now = new Date();
  if (query.status === 'Completed') {
    conditions.push({ status: 'Completed' });
  } else if (query.status === 'Pending') {
    conditions.push({ status: 'Pending', dueDate: { $gte: now } });
  } else if (query.status === 'Overdue') {
    conditions.push({ status: { $in: ['Pending', 'Overdue'] }, dueDate: { $lt: now } });
  }

  if (query.assignedTo) {
    conditions.push({ assignedTo: query.assignedTo });
  }

  if (query.entityType) {
    conditions.push({ 'relatedTo.entityType': query.entityType });
  }

  if (query.entityId) {
    conditions.push({ 'relatedTo.entityId': query.entityId });
  }

  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);
  if (dateRange) {
    conditions.push({ dueDate: dateRange });
  }

  const filter = conditions.length > 0 ? { $and: conditions } : {};
  const { page, limit, skip } = buildPagination(query);
  const sort = buildSort(query, ACTIVITY_SORT_FIELDS, { dueDate: 1 });

  const [rawItems, total] = await Promise.all([
    Activity.find(filter)
      .populate('assignedTo', 'name email role')
      .populate('createdBy', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Activity.countDocuments(filter),
  ]);

  const items = rawItems.map(normalizeActivity);
  return formatPaginatedResult({ items, total, page, limit });
};

const getActivityById = async (activityId, actingUser) => {
  const activity = await Activity.findById(activityId)
    .populate('assignedTo', 'name email role')
    .populate('createdBy', 'name email role')
    .populate('completedBy', 'name email role');

  if (!activity) {
    throw ApiError.notFound('Activity not found');
  }

  await assertActivityAccess(actingUser, activity);
  return normalizeActivity(activity);
};

const updateActivity = async (activityId, updates, actingUser) => {
  const activity = await Activity.findById(activityId);
  if (!activity) {
    throw ApiError.notFound('Activity not found');
  }

  await assertActivityAccess(actingUser, activity);

  if (activity.status === 'Completed') {
    throw ApiError.badRequest('Completed activities cannot be modified');
  }

  if (updates.assignedTo !== undefined) {
    if (
      actingUser.role === ROLES.SALES_EXECUTIVE &&
      updates.assignedTo.toString() !== actingUser._id.toString()
    ) {
      throw ApiError.forbidden('Sales Executives cannot reassign activities to other users');
    }
    if (updates.assignedTo.toString() !== activity.assignedTo.toString()) {
      const assignee = await validateAssignableExecutive(updates.assignedTo, actingUser, {
        allowManagerSelf: true,
      });
      activity.assignedTo = assignee._id;
    }
  }

  if (updates.type !== undefined) activity.type = updates.type;
  if (updates.title !== undefined) activity.title = updates.title;
  if (updates.description !== undefined) activity.description = updates.description;
  if (updates.dueDate !== undefined) activity.dueDate = new Date(updates.dueDate);

  await activity.save();

  const populated = await activity.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'createdBy', select: 'name email role' },
  ]);

  return normalizeActivity(populated);
};

const markActivityCompleted = async (activityId, actingUser) => {
  const activity = await Activity.findById(activityId);
  if (!activity) {
    throw ApiError.notFound('Activity not found');
  }

  await assertActivityAccess(actingUser, activity);

  if (activity.status === 'Completed') {
    throw ApiError.badRequest('Activity is already marked as completed');
  }

  activity.status = 'Completed';
  activity.completedAt = new Date();
  activity.completedBy = actingUser._id;
  await activity.save();

  const action =
    activity.type === 'Follow-up' ? 'FOLLOWUP_COMPLETED' : 'ACTIVITY_COMPLETED';

  await recordTimelineEvent({
    action,
    entityType: activity.relatedTo.entityType,
    entityId: activity.relatedTo.entityId,
    relatedLead: activity.relatedTo.entityType === 'Lead' ? activity.relatedTo.entityId : null,
    relatedCustomer:
      activity.relatedTo.entityType === 'Customer' ? activity.relatedTo.entityId : null,
    relatedDeal: activity.relatedTo.entityType === 'Deal' ? activity.relatedTo.entityId : null,
    performedBy: actingUser._id,
    previousValue: 'Pending',
    newValue: 'Completed',
    description: `${activity.type} '${activity.title}' completed by ${actingUser.name}`,
  });

  const populated = await activity.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'completedBy', select: 'name email role' },
  ]);

  return normalizeActivity(populated);
};

const deleteActivity = async (activityId, actingUser) => {
  const activity = await Activity.findById(activityId);
  if (!activity) {
    throw ApiError.notFound('Activity not found');
  }

  await assertActivityAccess(actingUser, activity);

  if (
    actingUser.role === ROLES.SALES_EXECUTIVE &&
    activity.createdBy.toString() !== actingUser._id.toString()
  ) {
    throw ApiError.forbidden('Sales Executives can only delete activities they created');
  }

  await activity.deleteOne();
};

module.exports = {
  createActivity,
  getActivities,
  getActivityById,
  updateActivity,
  markActivityCompleted,
  deleteActivity,
};
