import { z } from 'zod';
import { dateString, paginationQuery } from './common.js';

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');

const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(100);
const email = z.string().trim().toLowerCase().email('Invalid email address').max(255);
const phone = z.string().trim().regex(/^[0-9+\-\s()]{7,20}$/, 'Invalid phone number');
const specialization = z.string().trim().min(2).max(100);
const gender = z.enum(['male', 'female', 'other']);
const dob = dateString.refine((s) => s <= new Date().toISOString().slice(0, 10), 'Date of birth cannot be in the future');

const roleEnum = z.enum(['patient', 'doctor', 'admin']);

// accepts true/false as JSON booleans or as "true"/"false" strings (query string / form input)
const boolish = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());

/** Shared "doctors must have a specialization" rule */
const needsSpecialization = (data, ctx) => {
  if (data.role === 'doctor' && !data.specialization) {
    ctx.addIssue({ code: 'custom', path: ['specialization'], message: 'Specialization is required for doctors' });
  }
};

/** Public self-registration: patient or doctor only. Admins can never self-register. */
export const registerSchema = z
  .object({
    name,
    email,
    password,
    role: z.enum(['patient', 'doctor']).default('patient'),
    phone: phone.optional(),
    specialization: specialization.optional(),
    dob: dob.optional(),
    gender: gender.optional(),
  })
  .superRefine(needsSpecialization);

export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
});

/** Admin creating a user. fixedRole is set by /doctors and /patients routers. */
export const createUserSchema = (fixedRole) =>
  z
    .object({
      name,
      email,
      password,
      role: fixedRole ? z.literal(fixedRole).default(fixedRole) : roleEnum.default('patient'),
      phone: phone.optional(),
      specialization: specialization.optional(),
      dob: dob.optional(),
      gender: gender.optional(),
    })
    .superRefine(needsSpecialization);

const nonEmpty = (o) => Object.keys(o).length > 0;

export const updateUserSchema = z
  .object({
    name: name.optional(),
    email: email.optional(),
    password: password.optional(),
    phone: phone.nullable().optional(),
    specialization: specialization.optional(), // cannot be blanked (doctors must keep one)
    dob: dob.nullable().optional(),
    gender: gender.nullable().optional(),
    is_active: boolish.optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

/** A user editing their own profile (no email/role/active changes) */
export const updateProfileSchema = z
  .object({
    name: name.optional(),
    phone: phone.nullable().optional(),
    specialization: specialization.optional(),
    dob: dob.nullable().optional(),
    gender: gender.nullable().optional(),
  })
  .refine(nonEmpty, 'At least one field is required');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: password,
});

export const listUsersQuery = paginationQuery.extend({
  search: z.string().trim().min(1).max(100).optional(),
  role: roleEnum.optional(),
});
