const { z } = require('zod');
const {
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEAD_PRIORITIES,
  ACTIVE_DEAL_STAGES,
} = require('../config/constants');
const {
  objectIdSchema,
  emailSchema,
  phoneSchema,
  dateStringSchema,
  paginationQuerySchema,
} = require('./common');

const nonConvertedStatuses = LEAD_STATUSES.filter((s) => s !== 'Converted');

const createLeadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  phone: phoneSchema,
  company: z.string().trim().max(150).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
  status: z.enum(nonConvertedStatuses).optional(),
  priority: z.enum(LEAD_PRIORITIES).optional(),
  assignedTo: objectIdSchema.nullable().optional(),
  description: z.string().trim().max(2000).optional(),
});

const updateLeadSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    company: z.string().trim().max(150).optional(),
    source: z.enum(LEAD_SOURCES).optional(),
    priority: z.enum(LEAD_PRIORITIES).optional(),
    description: z.string().trim().max(2000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const updateLeadStatusSchema = z.object({
  status: z.enum(LEAD_STATUSES).refine(
    (val) => val !== 'Converted',
    'Lead cannot be marked Converted directly. Use the /convert endpoint.'
  ),
});

const assignLeadSchema = z.object({
  assignedTo: objectIdSchema,
});

const addressSchema = z.object({
  street: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(30).optional(),
});

const convertLeadSchema = z.object({
  customerName: z.string().trim().min(2).max(120).optional(),
  email: emailSchema.optional(),
  phone: phoneSchema.optional(),
  company: z.string().trim().max(150).optional(),
  address: addressSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
  dealName: z.string().trim().min(2).max(160).optional(),
  dealValue: z
    .number({ required_error: 'dealValue is required for lead conversion' })
    .positive('Deal value must be greater than zero'),
  probability: z.number().min(0).max(100).optional(),
  expectedClosingDate: dateStringSchema,
  stage: z.enum(ACTIVE_DEAL_STAGES).optional(),
  assignedTo: objectIdSchema.optional(),
  description: z.string().trim().max(2000).optional(),
});

const listLeadsQuerySchema = paginationQuerySchema.extend({
  status: z.string().trim().optional(),
  priority: z.string().trim().optional(),
  source: z.string().trim().optional(),
  assignedTo: objectIdSchema.optional(),
});

module.exports = {
  createLeadSchema,
  updateLeadSchema,
  updateLeadStatusSchema,
  assignLeadSchema,
  convertLeadSchema,
  listLeadsQuerySchema,
};
