const { z } = require('zod');

const objectIdRegex = /^[0-9a-fA-F]{24}$/;

const objectIdSchema = z
  .string()
  .trim()
  .regex(objectIdRegex, 'Invalid ObjectId format');

const idParamSchema = z.object({
  id: objectIdSchema,
});

const emailSchema = z
  .string({ required_error: 'Email is required' })
  .trim()
  .email('Invalid email format')
  .toLowerCase();

const phoneSchema = z
  .string({ required_error: 'Phone number is required' })
  .trim()
  .refine((val) => {
    if (!/^[+\d\s().-]+$/.test(val)) return false;
    const digits = val.replace(/\D/g, '');
    return digits.length >= 7 && digits.length <= 15;
  }, 'Invalid phone number format (must contain 7-15 digits)');

const dateStringSchema = z
  .string()
  .trim()
  .refine((val) => !Number.isNaN(Date.parse(val)), 'Invalid date format');

const passwordSchema = z
  .string({ required_error: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password cannot exceed 128 characters')
  .refine(
    (val) => /[A-Z]/.test(val) && /[a-z]/.test(val) && /\d/.test(val),
    'Password must contain at least one uppercase letter, one lowercase letter, and one digit'
  );

const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  sortBy: z.string().trim().optional(),
  sortOrder: z.enum(['asc', 'desc', 'ASC', 'DESC']).optional(),
  search: z.string().trim().max(200).optional(),
  startDate: dateStringSchema.optional(),
  endDate: dateStringSchema.optional(),
});

module.exports = {
  objectIdSchema,
  idParamSchema,
  emailSchema,
  phoneSchema,
  dateStringSchema,
  passwordSchema,
  paginationQuerySchema,
};
