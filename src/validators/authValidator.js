const { z } = require('zod');
const { ROLES } = require('../config/constants');
const { emailSchema, phoneSchema, passwordSchema } = require('./common');

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
  team: z.string().trim().max(80).optional(),
  role: z
    .string()
    .optional()
    .refine(
      (val) => val === undefined || val === ROLES.SALES_EXECUTIVE,
      'Public registration only permits the sales_executive role'
    ),
});

const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ required_error: 'Password is required' }).min(1, 'Password is required'),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().trim().min(1).optional(),
});

const logoutSchema = z.object({
  refreshToken: z.string().trim().min(1).optional(),
});

const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    phone: phoneSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update',
  });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

module.exports = {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  logoutSchema,
  updateProfileSchema,
  changePasswordSchema,
};
