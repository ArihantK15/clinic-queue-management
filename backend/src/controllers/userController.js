import { ApiError } from '../utils/ApiError.js';
import { pageMeta } from '../utils/sql.js';
import * as users from '../services/userService.js';

/**
 * CRUD controller. `role` pins it to one role (doctors / patients routers);
 * leave it undefined for the all-roles /users admin router.
 */
export const makeUserController = ({ role, label }) => {
  const notFound = () => new ApiError(404, `${label} not found`);
  // non-admins browsing doctors (e.g. patients booking) never see deactivated doctors
  const activeOnly = (req) => role === 'doctor' && req.user.role !== 'admin';

  return {
    async list(req, res) {
      const { search, page, limit, role: queryRole } = req.valid.query;
      const { rows, total } = await users.list({ role: role ?? queryRole, search, page, limit, activeOnly: activeOnly(req) });
      res.json({ success: true, data: rows, meta: pageMeta(page, limit, total) });
    },

    async get(req, res) {
      const user = await users.findById(req.valid.params.id, role);
      if (!user || (activeOnly(req) && !user.is_active)) throw notFound();
      res.json({ success: true, data: user });
    },

    async create(req, res) {
      const user = await users.create({ ...req.valid.body, role: role ?? req.valid.body.role });
      res.status(201).json({ success: true, message: `${label} created`, data: user });
    },

    async update(req, res) {
      if (req.valid.params.id === req.user.id && req.valid.body.is_active === false) {
        throw new ApiError(400, 'You cannot deactivate your own account');
      }
      const user = await users.update(req.valid.params.id, req.valid.body, role);
      if (!user) throw notFound();
      res.json({ success: true, message: `${label} updated`, data: user });
    },

    async remove(req, res) {
      const { id } = req.valid.params;
      if (id === req.user.id) throw new ApiError(400, 'You cannot delete your own account');
      if (!(await users.remove(id, role))) throw notFound();
      res.json({ success: true, message: `${label} deleted` });
    },
  };
};
