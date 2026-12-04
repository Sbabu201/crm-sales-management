const { z } = require('zod');
const { DEAL_STAGES } = require('../config/constants');
const {
  objectIdSchema,
  dateStringSchema,
  paginationQuerySchema,
} = require('./common');

const createDealSchema = z.object({
  dealName: z.string().trim().min(2).max(160),
  customer: objectIdSchema,
  lead: objectIdSchema.nullable().optional(),
  assignedTo: objectIdSchema.optional(),
  dealValue: z
    .number({ required_error: 'Deal value is required' })
    .positive('Deal value must be greater than zero'),
  probability: z.number().min(0).max(100).optional(),
  expectedClosingDate: dateStringSchema,
  stage: z.enum(DEAL_STAGES).optional(),
  lostReason: z.string().trim().max(500).optional(),
  wonNotes: z.string().trim().max(500).optional(),
  description: z.string().trim().max(2000).optional(),
});

const updateDealSchema = z
  .object({
    dealName: z.string().trim().min(2).max(160).optional(),
    dealValue: z.number().positive('Deal value must be greater than zero').optional(),
    probability: z.number().min(0).max(100).optional(),
    expectedClosingDate: dateStringSchema.optional(),
    description: z.string().trim().max(2000).optional(),
    wonNotes: z.string().trim().max(500).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const updateDealStageSchema = z.object({
  stage: z.enum(DEAL_STAGES),
  lostReason: z.string().trim().max(500).optional(),
  wonNotes: z.string().trim().max(500).optional(),
  probability: z.number().min(0).max(100).optional(),
});

const assignDealSchema = z.object({
  assignedTo: objectIdSchema,
});

const listDealsQuerySchema = paginationQuerySchema.extend({
  stage: z.string().trim().optional(),
  status: z.enum(['open', 'won', 'lost']).optional(),
  assignedTo: objectIdSchema.optional(),
  customer: objectIdSchema.optional(),
  minAmount: z.coerce.number().min(0).optional(),
  maxAmount: z.coerce.number().min(0).optional(),
  closingStartDate: dateStringSchema.optional(),
  closingEndDate: dateStringSchema.optional(),
});

module.exports = {
  createDealSchema,
  updateDealSchema,
  updateDealStageSchema,
  assignDealSchema,
  listDealsQuerySchema,
};
