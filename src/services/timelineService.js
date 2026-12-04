const { Timeline } = require('../models');

/**
 * Records a timeline / audit event. Accepts an optional Mongoose ClientSession
 * so transactional operations (like lead conversion) persist audit entries atomically.
 */
const recordTimelineEvent = async (
  {
    action,
    entityType,
    entityId,
    relatedLead = null,
    relatedCustomer = null,
    relatedDeal = null,
    performedBy,
    previousValue = null,
    newValue = null,
    description = '',
    metadata = null,
  },
  session = null
) => {
  const payload = {
    action,
    entityType,
    entityId,
    relatedLead,
    relatedCustomer,
    relatedDeal,
    performedBy,
    previousValue,
    newValue,
    description,
    metadata,
  };

  if (session) {
    const [entry] = await Timeline.create([payload], { session });
    return entry;
  }

  return Timeline.create(payload);
};

module.exports = {
  recordTimelineEvent,
};
