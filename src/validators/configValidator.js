const { z } = require('zod');
const {
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  TIMELINE_ACTIONS,
  TIMELINE_ENTITY_TYPES,
} = require('../config/constants');
const {
  objectIdSchema,
  dateStringSchema,
  paginationQuerySchema,
} = require('./common');

const updateConfigSchema = z
  .object({
    defaultLeadPriority: z.enum(LEAD_PRIORITIES).optional(),
    enabledLeadSources: z.array(z.enum(LEAD_SOURCES)).min(1).optional(),
    stageProbabilities: z
      .object({
        Qualification: z.number().min(0).max(100).optional(),
        Discovery: z.number().min(0).max(100).optional(),
        Proposal: z.number().min(0).max(100).optional(),
        Negotiation: z.number().min(0).max(100).optional(),
      })
      .optional(),
    allowAdminReopenClosedDeals: z.boolean().optional(),
    requireExpectedClosingDateInFuture: z.boolean().optional(),
    defaultCurrency: z.string().trim().min(3).max(5).toUpperCase().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one configuration setting must be provided',
  });

const analyticsQuerySchema = z.object({
  startDate: dateStringSchema.optional(),
  endDate: dateStringSchema.optional(),
  managerId: objectIdSchema.optional(),
  userId: objectIdSchema.optional(),
});

const timelineQuerySchema = paginationQuerySchema.extend({
  entityType: z.enum(TIMELINE_ENTITY_TYPES).optional(),
  entityId: objectIdSchema.optional(),
  action: z.enum(TIMELINE_ACTIONS).optional(),
  performedBy: objectIdSchema.optional(),
});

module.exports = {
  updateConfigSchema,
  analyticsQuerySchema,
  timelineQuerySchema,
};
