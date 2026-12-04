const { User } = require('../models');
const { ROLES } = require('../config/constants');
const ApiError = require('../utils/ApiError');

const getManagedTeamIds = async (managerId) => {
  const teamMembers = await User.find({ manager: managerId }).select('_id').lean();
  return [managerId, ...teamMembers.map((member) => member._id)];
};

const isIdInList = (targetId, idList) => {
  if (!targetId) return false;
  const normalized = targetId._id ? targetId._id.toString() : targetId.toString();
  return idList.some((id) => id.toString() === normalized);
};

const buildLeadScopeFilter = async (user) => {
  if (user.role === ROLES.ADMIN) return {};
  if (user.role === ROLES.SALES_EXECUTIVE) {
    return { assignedTo: user._id };
  }
  if (user.role === ROLES.SALES_MANAGER) {
    const [teamIds, otherManagerIds] = await Promise.all([
      getManagedTeamIds(user._id),
      User.find({ role: ROLES.SALES_MANAGER, _id: { $ne: user._id } }).distinct('_id'),
    ]);
    return {
      $or: [
        { assignedTo: { $in: teamIds } },
        { assignedTo: null, createdBy: { $nin: otherManagerIds } },
      ],
    };
  }
  return { _id: null };
};

const buildOwnerScopeFilter = async (user, ownerField = 'assignedTo') => {
  if (user.role === ROLES.ADMIN) return {};
  if (user.role === ROLES.SALES_EXECUTIVE) {
    return { [ownerField]: user._id };
  }
  if (user.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagedTeamIds(user._id);
    return { [ownerField]: { $in: teamIds } };
  }
  return { _id: null };
};

const buildActivityScopeFilter = async (user) => {
  if (user.role === ROLES.ADMIN) return {};
  if (user.role === ROLES.SALES_EXECUTIVE) {
    return {
      $or: [{ assignedTo: user._id }, { createdBy: user._id }],
    };
  }
  if (user.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagedTeamIds(user._id);
    return {
      $or: [{ assignedTo: { $in: teamIds } }, { createdBy: { $in: teamIds } }],
    };
  }
  return { _id: null };
};

const assertLeadAccess = async (user, lead) => {
  if (user.role === ROLES.ADMIN) return true;

  const assignedId = lead.assignedTo?._id || lead.assignedTo;

  if (user.role === ROLES.SALES_EXECUTIVE) {
    if (!assignedId || assignedId.toString() !== user._id.toString()) {
      throw ApiError.forbidden('You can only access leads assigned to you');
    }
    return true;
  }

  if (user.role === ROLES.SALES_MANAGER) {
    if (!assignedId) {
      // Unassigned lead: check if created by another manager outside this manager's team
      if (lead.createdBy) {
        const creator = await User.findById(lead.createdBy).select('role manager').lean();
        if (
          creator &&
          creator.role === ROLES.SALES_MANAGER &&
          creator._id.toString() !== user._id.toString()
        ) {
          throw ApiError.forbidden('This unassigned lead belongs to another manager');
        }
        if (
          creator &&
          creator.role === ROLES.SALES_EXECUTIVE &&
          creator.manager &&
          creator.manager.toString() !== user._id.toString()
        ) {
          throw ApiError.forbidden('This lead belongs to another manager team');
        }
      }
      return true;
    }

    const teamIds = await getManagedTeamIds(user._id);
    if (!isIdInList(assignedId, teamIds)) {
      throw ApiError.forbidden('You can only access leads within your team');
    }
    return true;
  }

  throw ApiError.forbidden();
};

const assertOwnerAccess = async (user, record, ownerField = 'assignedTo', resourceName = 'resource') => {
  if (user.role === ROLES.ADMIN) return true;

  const ownerId = record[ownerField]?._id || record[ownerField];

  if (user.role === ROLES.SALES_EXECUTIVE) {
    if (!ownerId || ownerId.toString() !== user._id.toString()) {
      throw ApiError.forbidden(`You can only access ${resourceName} assigned to you`);
    }
    return true;
  }

  if (user.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagedTeamIds(user._id);
    if (!ownerId || !isIdInList(ownerId, teamIds)) {
      throw ApiError.forbidden(`You can only access ${resourceName} within your team`);
    }
    return true;
  }

  throw ApiError.forbidden();
};

const assertActivityAccess = async (user, activity) => {
  if (user.role === ROLES.ADMIN) return true;

  const assignedId = activity.assignedTo?._id || activity.assignedTo;
  const createdById = activity.createdBy?._id || activity.createdBy;

  if (user.role === ROLES.SALES_EXECUTIVE) {
    const isOwner =
      (assignedId && assignedId.toString() === user._id.toString()) ||
      (createdById && createdById.toString() === user._id.toString());
    if (!isOwner) {
      throw ApiError.forbidden('You can only access activities assigned to or created by you');
    }
    return true;
  }

  if (user.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagedTeamIds(user._id);
    if (!isIdInList(assignedId, teamIds) && !isIdInList(createdById, teamIds)) {
      throw ApiError.forbidden('You can only access activities within your team');
    }
    return true;
  }

  throw ApiError.forbidden();
};

const validateAssignableExecutive = async (targetUserId, actingUser, { allowManagerSelf = false } = {}) => {
  const assignee = await User.findById(targetUserId).select('-password');
  if (!assignee) {
    throw ApiError.badRequest('Target user does not exist');
  }
  if (!assignee.isActive) {
    throw ApiError.badRequest('Inactive users cannot be assigned');
  }

  if (assignee.role !== ROLES.SALES_EXECUTIVE) {
    if (!(allowManagerSelf && assignee.role === ROLES.SALES_MANAGER && assignee._id.toString() === actingUser._id.toString())) {
      throw ApiError.badRequest('Records can only be assigned to an active Sales Executive');
    }
  }

  if (actingUser.role === ROLES.SALES_MANAGER) {
    const belongsToManager =
      (assignee.manager && assignee.manager.toString() === actingUser._id.toString()) ||
      (allowManagerSelf && assignee._id.toString() === actingUser._id.toString());

    if (!belongsToManager) {
      throw ApiError.forbidden('Sales Managers can only assign to Sales Executives in their own team');
    }
  }

  return assignee;
};

module.exports = {
  getManagedTeamIds,
  isIdInList,
  buildLeadScopeFilter,
  buildOwnerScopeFilter,
  buildActivityScopeFilter,
  assertLeadAccess,
  assertOwnerAccess,
  assertActivityAccess,
  validateAssignableExecutive,
};
