const mongoose = require('mongoose');
const { Lead, Customer, Deal, Activity, User } = require('../models');
const {
  ROLES,
  DEAL_STAGES,
  ACTIVE_DEAL_STAGES,
} = require('../config/constants');
const ApiError = require('../utils/ApiError');
const { buildDateRangeFilter } = require('../utils/queryBuilder');
const { getManagedTeamIds } = require('./rbacService');

const resolveAnalyticsOwnerScope = async (actingUser, query = {}) => {
  if (actingUser.role === ROLES.SALES_EXECUTIVE) {
    return { $eq: actingUser._id };
  }

  if (actingUser.role === ROLES.SALES_MANAGER) {
    const teamIds = await getManagedTeamIds(actingUser._id);
    if (query.userId) {
      const allowed = teamIds.some((id) => id.toString() === query.userId);
      if (!allowed) {
        throw ApiError.forbidden('Requested userId is outside your managed team');
      }
      return { $eq: new mongoose.Types.ObjectId(query.userId) };
    }
    return { $in: teamIds };
  }

  // Admin
  if (query.userId) {
    return { $eq: new mongoose.Types.ObjectId(query.userId) };
  }
  if (query.managerId) {
    const teamIds = await getManagedTeamIds(new mongoose.Types.ObjectId(query.managerId));
    return { $in: teamIds };
  }
  return null;
};

const getDashboardStats = async (query, actingUser) => {
  const ownerScope = await resolveAnalyticsOwnerScope(actingUser, query);
  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);

  const baseMatch = {};
  if (ownerScope) baseMatch.assignedTo = ownerScope;
  if (dateRange) baseMatch.createdAt = dateRange;

  const now = new Date();

  const [leadAgg, customerCount, dealAgg, activityAgg] = await Promise.all([
    Lead.aggregate([
      { $match: baseMatch },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                totalLeads: { $sum: 1 },
                newLeads: { $sum: { $cond: [{ $eq: ['$status', 'New'] }, 1, 0] } },
                qualifiedLeads: { $sum: { $cond: [{ $eq: ['$status', 'Qualified'] }, 1, 0] } },
                convertedLeads: { $sum: { $cond: [{ $eq: ['$status', 'Converted'] }, 1, 0] } },
              },
            },
          ],
          byStatus: [{ $group: { _id: '$status', count: { $sum: 1 } } }],
          bySource: [{ $group: { _id: '$source', count: { $sum: 1 } } }],
        },
      },
    ]),
    Customer.countDocuments(baseMatch),
    Deal.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: null,
          totalDeals: { $sum: 1 },
          openDeals: {
            $sum: { $cond: [{ $in: ['$stage', ACTIVE_DEAL_STAGES] }, 1, 0] },
          },
          wonDeals: { $sum: { $cond: [{ $eq: ['$stage', 'Won'] }, 1, 0] } },
          lostDeals: { $sum: { $cond: [{ $eq: ['$stage', 'Lost'] }, 1, 0] } },
          totalRevenue: {
            $sum: { $cond: [{ $eq: ['$stage', 'Won'] }, '$dealValue', 0] },
          },
          expectedRevenue: {
            $sum: {
              $cond: [{ $in: ['$stage', ACTIVE_DEAL_STAGES] }, '$expectedRevenue', 0],
            },
          },
          pipelineValue: {
            $sum: {
              $cond: [{ $in: ['$stage', ACTIVE_DEAL_STAGES] }, '$dealValue', 0],
            },
          },
        },
      },
    ]),
    Activity.aggregate([
      { $match: baseMatch },
      {
        $group: {
          _id: null,
          totalActivities: { $sum: 1 },
          completedActivities: {
            $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
          },
          pendingActivities: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$status', 'Pending'] }, { $gte: ['$dueDate', now] }] },
                1,
                0,
              ],
            },
          },
          overdueActivities: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$status', 'Completed'] }, { $lt: ['$dueDate', now] }] },
                1,
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const leadSummary = leadAgg[0]?.summary[0] || {
    totalLeads: 0,
    newLeads: 0,
    qualifiedLeads: 0,
    convertedLeads: 0,
  };
  const dealSummary = dealAgg[0] || {
    totalDeals: 0,
    openDeals: 0,
    wonDeals: 0,
    lostDeals: 0,
    totalRevenue: 0,
    expectedRevenue: 0,
    pipelineValue: 0,
  };
  const activitySummary = activityAgg[0] || {
    totalActivities: 0,
    completedActivities: 0,
    pendingActivities: 0,
    overdueActivities: 0,
  };

  const conversionRate =
    leadSummary.totalLeads > 0
      ? Number(((leadSummary.convertedLeads / leadSummary.totalLeads) * 100).toFixed(2))
      : 0;

  const closedDeals = dealSummary.wonDeals + dealSummary.lostDeals;
  const winRate =
    closedDeals > 0 ? Number(((dealSummary.wonDeals / closedDeals) * 100).toFixed(2)) : 0;

  return {
    totalLeads: leadSummary.totalLeads,
    newLeads: leadSummary.newLeads,
    qualifiedLeads: leadSummary.qualifiedLeads,
    convertedLeads: leadSummary.convertedLeads,
    leadsByStatus: leadAgg[0]?.byStatus || [],
    leadsBySource: leadAgg[0]?.bySource || [],
    totalCustomers: customerCount,
    totalDeals: dealSummary.totalDeals,
    openDeals: dealSummary.openDeals,
    wonDeals: dealSummary.wonDeals,
    lostDeals: dealSummary.lostDeals,
    totalRevenue: Number(dealSummary.totalRevenue.toFixed(2)),
    expectedRevenue: Number(dealSummary.expectedRevenue.toFixed(2)),
    pipelineValue: Number(dealSummary.pipelineValue.toFixed(2)),
    conversionRate,
    winRate,
    pendingActivities: activitySummary.pendingActivities,
    overdueActivities: activitySummary.overdueActivities,
    completedActivities: activitySummary.completedActivities,
  };
};

const getSalesPipeline = async (query, actingUser) => {
  const ownerScope = await resolveAnalyticsOwnerScope(actingUser, query);
  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);

  const match = {};
  if (ownerScope) match.assignedTo = ownerScope;
  if (dateRange) match.createdAt = dateRange;

  const stageRows = await Deal.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$stage',
        count: { $sum: 1 },
        totalValue: { $sum: '$dealValue' },
        expectedRevenue: { $sum: '$expectedRevenue' },
      },
    },
  ]);

  const byStage = new Map(stageRows.map((row) => [row._id, row]));

  const stages = DEAL_STAGES.map((stage) => {
    const row = byStage.get(stage);
    return {
      stage,
      count: row ? row.count : 0,
      totalValue: row ? Number(row.totalValue.toFixed(2)) : 0,
      expectedRevenue: row ? Number(row.expectedRevenue.toFixed(2)) : 0,
    };
  });

  return { stages };
};

const getTeamPerformance = async (query, actingUser) => {
  if (actingUser.role === ROLES.SALES_EXECUTIVE) {
    throw ApiError.forbidden('Only Admins and Sales Managers can view team performance');
  }

  const userFilter = { role: ROLES.SALES_EXECUTIVE };
  if (actingUser.role === ROLES.SALES_MANAGER) {
    userFilter.manager = actingUser._id;
  } else if (query.managerId) {
    userFilter.manager = new mongoose.Types.ObjectId(query.managerId);
  }

  const executives = await User.find(userFilter)
    .select('name email phone isActive team manager')
    .sort({ name: 1 })
    .lean();

  if (executives.length === 0) {
    return { teamMembers: [] };
  }

  const execIds = executives.map((e) => e._id);
  const dateRange = buildDateRangeFilter(query.startDate, query.endDate);
  const match = { assignedTo: { $in: execIds } };
  if (dateRange) match.createdAt = dateRange;

  const now = new Date();

  const [leadStats, dealStats, activityStats] = await Promise.all([
    Lead.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$assignedTo',
          totalLeads: { $sum: 1 },
          qualifiedLeads: { $sum: { $cond: [{ $eq: ['$status', 'Qualified'] }, 1, 0] } },
          convertedLeads: { $sum: { $cond: [{ $eq: ['$status', 'Converted'] }, 1, 0] } },
        },
      },
    ]),
    Deal.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$assignedTo',
          totalDeals: { $sum: 1 },
          openDeals: {
            $sum: { $cond: [{ $in: ['$stage', ACTIVE_DEAL_STAGES] }, 1, 0] },
          },
          wonDeals: { $sum: { $cond: [{ $eq: ['$stage', 'Won'] }, 1, 0] } },
          lostDeals: { $sum: { $cond: [{ $eq: ['$stage', 'Lost'] }, 1, 0] } },
          totalRevenue: {
            $sum: { $cond: [{ $eq: ['$stage', 'Won'] }, '$dealValue', 0] },
          },
          expectedRevenue: {
            $sum: {
              $cond: [{ $in: ['$stage', ACTIVE_DEAL_STAGES] }, '$expectedRevenue', 0],
            },
          },
        },
      },
    ]),
    Activity.aggregate([
      { $match: match },
      {
        $group: {
          _id: '$assignedTo',
          pendingActivities: {
            $sum: {
              $cond: [
                { $and: [{ $eq: ['$status', 'Pending'] }, { $gte: ['$dueDate', now] }] },
                1,
                0,
              ],
            },
          },
          overdueActivities: {
            $sum: {
              $cond: [
                { $and: [{ $ne: ['$status', 'Completed'] }, { $lt: ['$dueDate', now] }] },
                1,
                0,
              ],
            },
          },
          completedActivities: {
            $sum: { $cond: [{ $eq: ['$status', 'Completed'] }, 1, 0] },
          },
        },
      },
    ]),
  ]);

  const leadMap = new Map(leadStats.map((r) => [r._id.toString(), r]));
  const dealMap = new Map(dealStats.map((r) => [r._id.toString(), r]));
  const activityMap = new Map(activityStats.map((r) => [r._id.toString(), r]));

  const teamMembers = executives.map((exec) => {
    const id = exec._id.toString();
    const l = leadMap.get(id) || { totalLeads: 0, qualifiedLeads: 0, convertedLeads: 0 };
    const d = dealMap.get(id) || {
      totalDeals: 0,
      openDeals: 0,
      wonDeals: 0,
      lostDeals: 0,
      totalRevenue: 0,
      expectedRevenue: 0,
    };
    const a = activityMap.get(id) || {
      pendingActivities: 0,
      overdueActivities: 0,
      completedActivities: 0,
    };

    const leadConversionRate =
      l.totalLeads > 0 ? Number(((l.convertedLeads / l.totalLeads) * 100).toFixed(2)) : 0;

    return {
      user: {
        _id: exec._id,
        name: exec.name,
        email: exec.email,
        isActive: exec.isActive,
        team: exec.team,
      },
      leads: {
        totalLeads: l.totalLeads,
        qualifiedLeads: l.qualifiedLeads,
        convertedLeads: l.convertedLeads,
        conversionRate: leadConversionRate,
      },
      deals: {
        totalDeals: d.totalDeals,
        openDeals: d.openDeals,
        wonDeals: d.wonDeals,
        lostDeals: d.lostDeals,
        totalRevenue: Number(d.totalRevenue.toFixed(2)),
        expectedRevenue: Number(d.expectedRevenue.toFixed(2)),
      },
      activities: {
        pendingActivities: a.pendingActivities,
        overdueActivities: a.overdueActivities,
        completedActivities: a.completedActivities,
      },
    };
  });

  return { teamMembers };
};

module.exports = {
  getDashboardStats,
  getSalesPipeline,
  getTeamPerformance,
};
