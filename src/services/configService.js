const { CrmConfig } = require('../models');
const { recordTimelineEvent } = require('./timelineService');

const getOrCreateConfig = async () => {
  let config = await CrmConfig.findOne({ key: 'default' });
  if (!config) {
    config = await CrmConfig.create({ key: 'default' });
  }
  return config;
};

const updateConfig = async (updates, actingUser) => {
  const config = await getOrCreateConfig();
  const previousValue = {
    defaultLeadPriority: config.defaultLeadPriority,
    enabledLeadSources: config.enabledLeadSources,
    stageProbabilities: config.stageProbabilities,
    allowAdminReopenClosedDeals: config.allowAdminReopenClosedDeals,
    requireExpectedClosingDateInFuture: config.requireExpectedClosingDateInFuture,
    defaultCurrency: config.defaultCurrency,
  };

  if (updates.defaultLeadPriority !== undefined) {
    config.defaultLeadPriority = updates.defaultLeadPriority;
  }
  if (updates.enabledLeadSources !== undefined) {
    config.enabledLeadSources = updates.enabledLeadSources;
  }
  if (updates.stageProbabilities !== undefined) {
    config.stageProbabilities = {
      ...config.stageProbabilities.toObject(),
      ...updates.stageProbabilities,
      Won: 100,
      Lost: 0,
    };
  }
  if (updates.allowAdminReopenClosedDeals !== undefined) {
    config.allowAdminReopenClosedDeals = updates.allowAdminReopenClosedDeals;
  }
  if (updates.requireExpectedClosingDateInFuture !== undefined) {
    config.requireExpectedClosingDateInFuture = updates.requireExpectedClosingDateInFuture;
  }
  if (updates.defaultCurrency !== undefined) {
    config.defaultCurrency = updates.defaultCurrency;
  }

  config.updatedBy = actingUser._id;
  await config.save();

  await recordTimelineEvent({
    action: 'CONFIG_UPDATED',
    entityType: 'CrmConfig',
    entityId: config._id,
    performedBy: actingUser._id,
    previousValue,
    newValue: {
      defaultLeadPriority: config.defaultLeadPriority,
      enabledLeadSources: config.enabledLeadSources,
      stageProbabilities: config.stageProbabilities,
      allowAdminReopenClosedDeals: config.allowAdminReopenClosedDeals,
      requireExpectedClosingDateInFuture: config.requireExpectedClosingDateInFuture,
      defaultCurrency: config.defaultCurrency,
    },
    description: `CRM configuration updated by ${actingUser.name}`,
  });

  return config;
};

module.exports = {
  getOrCreateConfig,
  updateConfig,
};
