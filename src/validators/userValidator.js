const { z } = require('zod');
const { ROLE_LIST } = require('../config/constants');
const {
  objectIdSchema,
  emailSchema,
  phoneSchema,
  passwordSchema,
  paginationQuerySchema,
} = require('./common');

const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  role: z.enum(ROLE_LIST),
  manager: objectIdSchema.nullable().optional(),
  team: z.string().trim().max(80).nullable().optional(),
  isActive: z.boolean().optional(),
});

const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
    role: z.enum(ROLE_LIST).optional(),
    manager: objectIdSchema.nullable().optional(),
    team: z.string().trim().max(80).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const updateUserStatusSchema = z.object({
  isActive: z.boolean({ required_error: 'isActive boolean is required' }),
});

const listUsersQuerySchema = paginationQuerySchema.extend({
  role: z.enum(ROLE_LIST).optional(),
  isActive: z.enum(['true', 'false']).optional(),
  manager: objectIdSchema.optional(),
});

module.exports = {
  createUserSchema,
  updateUserSchema,
  updateUserStatusSchema,
  listUsersQuerySchema,
};
