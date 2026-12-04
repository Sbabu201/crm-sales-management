const { z } = require('zod');
const {
  ACTIVITY_TYPES,
  ACTIVITY_STATUSES,
  RELATED_ENTITY_TYPES,
} = require('../config/constants');
const {
  objectIdSchema,
  dateStringSchema,
  paginationQuerySchema,
} = require('./common');

const createActivitySchema = z
  .object({
    type: z.enum(ACTIVITY_TYPES),
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).optional(),
    assignedTo: objectIdSchema.optional(),
    dueDate: dateStringSchema.optional(),
    relatedTo: z.object({
      entityType: z.enum(RELATED_ENTITY_TYPES),
      entityId: objectIdSchema,
    }),
  })
  .refine(
    (data) => data.type === 'Note' || Boolean(data.dueDate),
    {
      message: 'dueDate is required for non-Note activities',
      path: ['dueDate'],
    }
  );

const updateActivitySchema = z
  .object({
    type: z.enum(ACTIVITY_TYPES).optional(),
    title: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    assignedTo: objectIdSchema.optional(),
    dueDate: dateStringSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const listActivitiesQuerySchema = paginationQuerySchema.extend({
  type: z.string().trim().optional(),
  status: z.enum(ACTIVITY_STATUSES).optional(),
  assignedTo: objectIdSchema.optional(),
  entityType: z.enum(RELATED_ENTITY_TYPES).optional(),
  entityId: objectIdSchema.optional(),
});

module.exports = {
  createActivitySchema,
  updateActivitySchema,
  listActivitiesQuerySchema,
};
