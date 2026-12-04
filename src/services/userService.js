const {
  User,
  Lead,
  Customer,
  Deal,
  Activity,
  RefreshToken,
} = require('../models');
const { ROLES } = require('../config/constants');
const ApiError = require('../utils/ApiError');
const {
  escapeRegex,
  buildPagination,
  buildSort,
  buildDateRangeFilter,
  formatPaginatedResult,
} = require('../utils/queryBuilder');

const USER_SORT_FIELDS = ['name', 'email', 'role', 'isActive', 'createdAt', 'updatedAt'];

const validateManagerAssignment = async (managerId, userId = null) => {
  if (!managerId) return null;
  if (userId && managerId.toString() === userId.toString()) {
    throw ApiError.badRequest('A user cannot be their own manager');
  }
  const manager = await User.findById(managerId).select('role isActive').lean();
  if (!manager) {
    throw ApiError.badRequest('Assigned manager does not exist');
  }
  if (!manager.isActive) {
    throw ApiError.badRequest('Cannot assign an inactive manager');
  }
  if (manager.role !== ROLES.SALES_MANAGER && manager.role !== ROLES.ADMIN) {
    throw ApiError.badRequest('Manager reference must be a Sales Manager or Admin');
  }
  return managerId;
};

const createUser = async (payload) => {
  const existing = await User.findOne({ email: payload.email }).lean();
  if (existing) {
    throw ApiError.conflict('Email is already registered');
  }

  if (payload.manager) {
    await validateManagerAssignment(payload.manager);
  }

  const user = await User.create({
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    password: payload.password,
    role: payload.role,
    manager: payload.manager || null,
    team: payload.team || null,
    isActive: payload.isActive !== undefined ? payload.isActive : true,
  });

  return user.populate('manager', 'name email role');
};

const getUsers = async (query) => {
  const filter = {};

  if (query.search) {
    const regex = new RegExp(escapeRegex(query.search), 'i');
    filter.$or = [{ name: regex }, { email: regex }];
  }

  if (query.role) {
    filter.role = query.role;
  }

  if (query.isActive !== undefined) {
    filter.isActive = query.isActive === 'true';
  }

  if (query.manager) {
    filter.manager = query.manager;
  }

  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);
  if (dateRange) {
    filter.createdAt = dateRange;
  }

  const { page, limit, skip } = buildPagination(query);
  const sort = buildSort(query, USER_SORT_FIELDS, { createdAt: -1 });

  const [items, total] = await Promise.all([
    User.find(filter)
      .populate('manager', 'name email role')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    User.countDocuments(filter),
  ]);

  return formatPaginatedResult({ items, total, page, limit });
};

const getTeamUsers = async (actingUser, query = {}) => {
  const filter = {
    role: ROLES.SALES_EXECUTIVE,
    isActive: true,
  };

  if (actingUser.role === ROLES.SALES_MANAGER) {
    filter.manager = actingUser._id;
  } else if (query.manager) {
    filter.manager = query.manager;
  }

  return User.find(filter)
    .select('name email phone role manager team isActive')
    .populate('manager', 'name email')
    .sort({ name: 1 })
    .lean();
};

const getUserById = async (userId) => {
  const user = await User.findById(userId).populate('manager', 'name email role');
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  return user;
};

const updateUser = async (userId, updates, actingUser) => {
  const user = await User.findById(userId).select('+tokenVersion');
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  if (user._id.toString() === actingUser._id.toString()) {
    if (updates.isActive === false) {
      throw ApiError.badRequest('You cannot deactivate your own account');
    }
    if (updates.role && updates.role !== user.role) {
      throw ApiError.badRequest('You cannot change your own role');
    }
  }

  if (updates.email && updates.email !== user.email) {
    const duplicate = await User.findOne({
      email: updates.email,
      _id: { $ne: user._id },
    }).lean();
    if (duplicate) {
      throw ApiError.conflict('Email is already in use by another user');
    }
    user.email = updates.email;
  }

  if (updates.manager !== undefined) {
    if (updates.manager === null) {
      user.manager = null;
    } else {
      await validateManagerAssignment(updates.manager, user._id);
      user.manager = updates.manager;
    }
  }

  if (updates.name !== undefined) user.name = updates.name;
  if (updates.phone !== undefined) user.phone = updates.phone;
  if (updates.role !== undefined) user.role = updates.role;
  if (updates.team !== undefined) user.team = updates.team;

  if (updates.isActive !== undefined) {
    const wasActive = user.isActive;
    user.isActive = updates.isActive;
    if (wasActive && !updates.isActive) {
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await RefreshToken.updateMany(
        { user: user._id, revokedAt: null },
        { revokedAt: new Date() }
      );
    }
  }

  await user.save();
  return user.populate('manager', 'name email role');
};

const updateUserStatus = async (userId, isActive, actingUser) => {
  const user = await User.findById(userId).select('+tokenVersion');
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  if (user._id.toString() === actingUser._id.toString() && !isActive) {
    throw ApiError.badRequest('You cannot deactivate your own account');
  }

  user.isActive = isActive;
  if (!isActive) {
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await RefreshToken.updateMany(
      { user: user._id, revokedAt: null },
      { revokedAt: new Date() }
    );
  }

  await user.save();
  return user;
};

const deleteUser = async (userId, actingUser) => {
  if (userId.toString() === actingUser._id.toString()) {
    throw ApiError.badRequest('You cannot delete your own account');
  }

  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  const [hasLeads, hasCustomers, hasDeals, hasActivities, hasDirectReports] = await Promise.all([
    Lead.exists({ $or: [{ assignedTo: user._id }, { createdBy: user._id }] }),
    Customer.exists({ $or: [{ assignedTo: user._id }, { createdBy: user._id }] }),
    Deal.exists({ $or: [{ assignedTo: user._id }, { createdBy: user._id }] }),
    Activity.exists({ $or: [{ assignedTo: user._id }, { createdBy: user._id }] }),
    User.exists({ manager: user._id }),
  ]);

  if (hasLeads || hasCustomers || hasDeals || hasActivities || hasDirectReports) {
    throw ApiError.conflict(
      'Cannot delete user with associated CRM records or direct reports. Deactivate the user instead.'
    );
  }

  await RefreshToken.deleteMany({ user: user._id });
  await user.deleteOne();
};

module.exports = {
  createUser,
  getUsers,
  getTeamUsers,
  getUserById,
  updateUser,
  updateUserStatus,
  deleteUser,
};
