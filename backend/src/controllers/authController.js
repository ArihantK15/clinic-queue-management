import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { ApiError } from '../utils/ApiError.js';
import * as users from '../services/userService.js';

const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });

export async function register(req, res) {
  const data = req.valid.body;
  if (await users.findAuthByEmail(data.email)) throw new ApiError(409, 'Email is already registered');
  const user = await users.create(data);
  res.status(201).json({ success: true, message: 'Registered successfully', data: { user, token: signToken(user) } });
}

export async function login(req, res) {
  const { email, password } = req.valid.body;
  const found = await users.findAuthByEmail(email);
  // same message for unknown email and wrong password (no account enumeration)
  if (!found || !(await users.comparePassword(password, found.password_hash))) {
    throw new ApiError(401, 'Invalid email or password');
  }
  if (!found.is_active) throw new ApiError(403, 'This account has been deactivated');
  const user = await users.findById(found.id);
  res.json({ success: true, message: 'Login successful', data: { user, token: signToken(user) } });
}

export const me = (req, res) => res.json({ success: true, data: req.user });

export async function updateMe(req, res) {
  const data = req.valid.body;
  if (data.specialization !== undefined && req.user.role !== 'doctor') {
    throw new ApiError(400, 'Only doctors can set a specialization');
  }
  const user = await users.update(req.user.id, data);
  res.json({ success: true, message: 'Profile updated', data: user });
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.valid.body;
  const found = await users.findAuthById(req.user.id);
  if (!(await users.comparePassword(currentPassword, found.password_hash))) {
    throw new ApiError(400, 'Current password is incorrect');
  }
  await users.setPassword(req.user.id, newPassword);
  res.json({ success: true, message: 'Password changed' });
}
