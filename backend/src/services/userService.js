import bcrypt from 'bcryptjs';
import { query } from '../db.js';
import { buildSet } from '../utils/sql.js';

const COLS = `id, name, email, role, phone, specialization,
  to_char(dob, 'YYYY-MM-DD') AS dob, gender, is_active, created_at, updated_at`;

const UPDATABLE = ['name', 'email', 'phone', 'specialization', 'dob', 'gender', 'is_active'];

export async function findById(id, role) {
  const rows = role
    ? await query(`SELECT ${COLS} FROM users WHERE id=$1 AND role=$2`, [id, role])
    : await query(`SELECT ${COLS} FROM users WHERE id=$1`, [id]);
  return rows[0] || null;
}

/** Includes password_hash: only for login / password change. */
export async function findAuthByEmail(email) {
  return (await query('SELECT * FROM users WHERE email=$1', [email]))[0] || null;
}

export async function findAuthById(id) {
  return (await query('SELECT * FROM users WHERE id=$1', [id]))[0] || null;
}

export async function list({ role, search, page, limit, activeOnly }) {
  const where = [];
  const params = [];
  if (activeOnly) where.push('is_active = TRUE');
  if (role) {
    params.push(role);
    where.push(`role=$${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    where.push(`(name ILIKE $${params.length} OR email ILIKE $${params.length})`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [{ count }] = await query(`SELECT COUNT(*)::int AS count FROM users ${w}`, params);
  const rows = await query(
    `SELECT ${COLS} FROM users ${w} ORDER BY id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, limit, (page - 1) * limit],
  );
  return { rows, total: count };
}

export async function create(data) {
  const hash = await bcrypt.hash(data.password, 10);
  const [row] = await query(
    `INSERT INTO users (name, email, password_hash, role, phone, specialization, dob, gender)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
    [data.name, data.email, hash, data.role, data.phone ?? null, data.specialization ?? null, data.dob ?? null, data.gender ?? null],
  );
  return findById(row.id);
}

export async function update(id, data, role) {
  const fields = {};
  for (const key of UPDATABLE) if (data[key] !== undefined) fields[key] = data[key];
  if (data.password) fields.password_hash = await bcrypt.hash(data.password, 10);
  fields.updated_at = new Date().toISOString();

  const { sql, params } = buildSet(fields, 3);
  const rows = await query(`UPDATE users SET ${sql} WHERE id=$1 AND ($2::text IS NULL OR role=$2) RETURNING id`, [id, role ?? null, ...params]);
  return rows[0] ? findById(id) : null;
}

export async function setPassword(id, password) {
  const hash = await bcrypt.hash(password, 10);
  await query('UPDATE users SET password_hash=$2, updated_at=NOW() WHERE id=$1', [id, hash]);
}

export async function remove(id, role) {
  const rows = await query('DELETE FROM users WHERE id=$1 AND ($2::text IS NULL OR role=$2) RETURNING id', [id, role ?? null]);
  return rows.length > 0;
}

export const comparePassword = (plain, hash) => bcrypt.compare(plain, hash);

/** Creates the default admin on first start (see config.admin). */
export async function ensureAdmin(admin) {
  if (!admin.password) return null;
  const existing = await findAuthByEmail(admin.email);
  if (existing) return existing;
  return create({ name: admin.name, email: admin.email, password: admin.password, role: 'admin' });
}
