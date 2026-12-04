const { z } = require('zod');
const { CUSTOMER_STATUSES } = require('../config/constants');
const {
  objectIdSchema,
  emailSchema,
  phoneSchema,
  paginationQuerySchema,
} = require('./common');

const addressSchema = z.object({
  street: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(30).optional(),
});

const createCustomerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: emailSchema,
  phone: phoneSchema,
  company: z.string().trim().max(150).optional(),
  address: addressSchema.optional(),
  assignedTo: objectIdSchema.optional(),
  status: z.enum(CUSTOMER_STATUSES).optional(),
  notes: z.string().trim().max(2000).optional(),
});

const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    company: z.string().trim().max(150).optional(),
    address: addressSchema.optional(),
    assignedTo: objectIdSchema.optional(),
    status: z.enum(CUSTOMER_STATUSES).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const listCustomersQuerySchema = paginationQuerySchema.extend({
  status: z.string().trim().optional(),
  assignedTo: objectIdSchema.optional(),
});

module.exports = {
  createCustomerSchema,
  updateCustomerSchema,
  listCustomersQuerySchema,
};
