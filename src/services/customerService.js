const { Customer, Deal } = require('../models');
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
  buildOwnerScopeFilter,
  assertOwnerAccess,
  validateAssignableExecutive,
} = require('./rbacService');
const { recordTimelineEvent } = require('./timelineService');

const CUSTOMER_SORT_FIELDS = ['name', 'email', 'company', 'status', 'createdAt', 'updatedAt'];

const parseMultiValue = (value) =>
  String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const createCustomer = async (payload, actingUser) => {
  const existing = await Customer.findOne({ email: payload.email }).lean();
  if (existing) {
    throw ApiError.conflict('A customer with this email already exists');
  }

  let assignedTo = null;
  if (actingUser.role === ROLES.SALES_EXECUTIVE) {
    if (payload.assignedTo && payload.assignedTo.toString() !== actingUser._id.toString()) {
      throw ApiError.forbidden('Sales Executives cannot assign customers to other users');
    }
    assignedTo = actingUser._id;
  } else if (payload.assignedTo) {
    const assignee = await validateAssignableExecutive(payload.assignedTo, actingUser, {
      allowManagerSelf: true,
    });
    assignedTo = assignee._id;
  } else if (actingUser.role === ROLES.SALES_MANAGER) {
    assignedTo = actingUser._id;
  }

  const customer = await Customer.create({
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    company: payload.company || '',
    address: payload.address || {},
    assignedTo,
    status: payload.status || 'Active',
    notes: payload.notes || '',
    createdBy: actingUser._id,
  });

  await recordTimelineEvent({
    action: 'CUSTOMER_CREATED',
    entityType: 'Customer',
    entityId: customer._id,
    relatedCustomer: customer._id,
    performedBy: actingUser._id,
    newValue: {
      name: customer.name,
      email: customer.email,
      status: customer.status,
    },
    description: `Customer '${customer.name}' created by ${actingUser.name}`,
  });

  return customer.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'originalLead', select: 'name email status source' },
  ]);
};

const getCustomers = async (query, actingUser) => {
  const scopeFilter = await buildOwnerScopeFilter(actingUser, 'assignedTo');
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

  if (query.assignedTo) {
    conditions.push({ assignedTo: query.assignedTo });
  }

  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);
  if (dateRange) {
    conditions.push({ createdAt: dateRange });
  }

  const filter = conditions.length > 0 ? { $and: conditions } : {};
  const { page, limit, skip } = buildPagination(query);
  const sort = buildSort(query, CUSTOMER_SORT_FIELDS, { createdAt: -1 });

  const [items, total] = await Promise.all([
    Customer.find(filter)
      .populate('assignedTo', 'name email role')
      .populate('originalLead', 'name email status source')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Customer.countDocuments(filter),
  ]);

  return formatPaginatedResult({ items, total, page, limit });
};

const getCustomerById = async (customerId, actingUser) => {
  const customer = await Customer.findById(customerId)
    .populate('assignedTo', 'name email role manager')
    .populate('originalLead', 'name email status source priority convertedAt')
    .populate('createdBy', 'name email role');

  if (!customer) {
    throw ApiError.notFound('Customer not found');
  }

  await assertOwnerAccess(actingUser, customer, 'assignedTo', 'customers');

  const deals = await Deal.find({ customer: customer._id })
    .select('dealName dealValue probability expectedRevenue stage expectedClosingDate assignedTo')
    .populate('assignedTo', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  const data = customer.toJSON();
  data.deals = deals;
  return data;
};

const updateCustomer = async (customerId, updates, actingUser) => {
  const customer = await Customer.findById(customerId);
  if (!customer) {
    throw ApiError.notFound('Customer not found');
  }

  await assertOwnerAccess(actingUser, customer, 'assignedTo', 'customers');

  if (updates.email && updates.email !== customer.email) {
    const duplicate = await Customer.findOne({
      email: updates.email,
      _id: { $ne: customer._id },
    }).lean();
    if (duplicate) {
      throw ApiError.conflict('Another customer already uses this email');
    }
  }

  if (updates.assignedTo !== undefined) {
    const currentAssigned = customer.assignedTo ? customer.assignedTo.toString() : null;
    if (updates.assignedTo !== currentAssigned) {
      if (actingUser.role === ROLES.SALES_EXECUTIVE) {
        throw ApiError.forbidden('Sales Executives cannot reassign customers');
      }
      const assignee = await validateAssignableExecutive(updates.assignedTo, actingUser, {
        allowManagerSelf: true,
      });
      customer.assignedTo = assignee._id;
    }
  }

  const changedFields = {};
  for (const field of ['name', 'email', 'phone', 'company', 'status', 'notes']) {
    if (updates[field] !== undefined && updates[field] !== customer[field]) {
      changedFields[field] = { from: customer[field], to: updates[field] };
      customer[field] = updates[field];
    }
  }

  if (updates.address !== undefined) {
    changedFields.address = {
      from: customer.address ? customer.address.toObject() : {},
      to: updates.address,
    };
    customer.address = {
      ...(customer.address ? customer.address.toObject() : {}),
      ...updates.address,
    };
  }

  customer.updatedBy = actingUser._id;
  await customer.save();

  if (Object.keys(changedFields).length > 0) {
    await recordTimelineEvent({
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: customer._id,
      relatedCustomer: customer._id,
      relatedLead: customer.originalLead || null,
      performedBy: actingUser._id,
      previousValue: Object.fromEntries(
        Object.entries(changedFields).map(([k, v]) => [k, v.from])
      ),
      newValue: Object.fromEntries(
        Object.entries(changedFields).map(([k, v]) => [k, v.to])
      ),
      description: `Customer '${customer.name}' updated by ${actingUser.name}`,
    });
  }

  return customer.populate([
    { path: 'assignedTo', select: 'name email role' },
    { path: 'originalLead', select: 'name email status source' },
  ]);
};

const deleteCustomer = async (customerId, actingUser) => {
  if (actingUser.role !== ROLES.ADMIN && actingUser.role !== ROLES.SALES_MANAGER) {
    throw ApiError.forbidden('Only Admins and Sales Managers can delete customers');
  }

  const customer = await Customer.findById(customerId);
  if (!customer) {
    throw ApiError.notFound('Customer not found');
  }

  await assertOwnerAccess(actingUser, customer, 'assignedTo', 'customers');

  const hasDeals = await Deal.exists({ customer: customer._id });
  if (hasDeals) {
    throw ApiError.conflict(
      'Cannot delete customer with associated deals. Archive/mark customer Inactive instead.'
    );
  }

  await customer.deleteOne();
};

module.exports = {
  createCustomer,
  getCustomers,
  getCustomerById,
  updateCustomer,
  deleteCustomer,
};
