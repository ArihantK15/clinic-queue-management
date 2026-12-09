import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api.js';
import { Empty, Field, Modal, Pager, useToast } from './ui.jsx';

/** Admin CRUD table for doctors or patients. */
export default function UserManager({ role }) {
  const base = role === 'doctor' ? '/doctors' : '/patients';
  const label = role === 'doctor' ? 'doctor' : 'patient';
  const { call } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null); // null | {} (create) | user (edit)

  const load = useCallback(
    () =>
      call(`${base}?page=${page}&limit=10${q ? `&search=${encodeURIComponent(q)}` : ''}`)
        .then((r) => {
          setRows(r.data);
          setMeta(r.meta);
        })
        .catch((e) => toast(errMsg(e), 'error')),
    [call, base, page, q, toast],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function toggle(u) {
    try {
      await call(`${base}/${u.id}`, { method: 'PUT', body: { is_active: !u.is_active } });
      toast(`${u.name} ${u.is_active ? 'deactivated' : 'reactivated'}`);
      load();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  }

  async function remove(u) {
    if (!window.confirm(`Delete ${u.name}? Their appointments are deleted too, and this cannot be undone.`)) return;
    try {
      await call(`${base}/${u.id}`, { method: 'DELETE' });
      toast(`${u.name} deleted`);
      load();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  }

  return (
    <section className="panel flush">
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(search.trim()); }}>
        <input type="search" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn ghost">Search</button>
        <span className="grow" />
        <button type="button" className="btn primary" onClick={() => setModal({})}>Add {label}</button>
      </form>

      {rows.length === 0 ? (
        <Empty title={`No ${label}s found`} hint={q ? 'Try a different name or email.' : `Add the first ${label} to get started.`} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th><th>Email</th>{role === 'doctor' ? <th>Specialization</th> : <th>Phone</th>}<th>Status</th><th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id} className={u.is_active ? '' : 'dim'}>
                  <td>{u.name}</td>
                  <td>{u.email}</td>
                  <td>{role === 'doctor' ? u.specialization : u.phone || '–'}</td>
                  <td><span className={`badge ${u.is_active ? 'completed' : 'cancelled'}`}>{u.is_active ? 'Active' : 'Deactivated'}</span></td>
                  <td className="actions">
                    <button className="btn ghost sm" onClick={() => setModal(u)}>Edit</button>
                    <button className="btn ghost sm" onClick={() => toggle(u)}>{u.is_active ? 'Deactivate' : 'Reactivate'}</button>
                    <button className="btn danger sm" onClick={() => remove(u)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={meta} page={page} setPage={setPage} />

      {modal && (
        <UserForm
          role={role}
          user={modal.id ? modal : null}
          base={base}
          onClose={() => setModal(null)}
          onSaved={() => { setModal(null); load(); }}
        />
      )}
    </section>
  );
}

function UserForm({ role, user, base, onClose, onSaved }) {
  const { call } = useAuth();
  const toast = useToast();
  const editing = Boolean(user);
  const [f, setF] = useState({
    name: user?.name || '',
    email: user?.email || '',
    password: '',
    phone: user?.phone || '',
    specialization: user?.specialization || '',
    gender: user?.gender || '',
    dob: user?.dob || '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const body = { name: f.name.trim(), email: f.email.trim() };
    if (f.password) body.password = f.password;
    if (role === 'doctor' && f.specialization.trim()) body.specialization = f.specialization.trim();
    for (const k of ['phone', 'gender', 'dob']) {
      const v = typeof f[k] === 'string' ? f[k].trim() : f[k];
      if (v) body[k] = v;
      else if (editing && user[k]) body[k] = null; // cleared in the form
    }
    try {
      await call(editing ? `${base}/${user.id}` : base, { method: editing ? 'PUT' : 'POST', body });
      toast(editing ? 'Changes saved' : `${role === 'doctor' ? 'Doctor' : 'Patient'} added`);
      onSaved();
    } catch (err) {
      toast(errMsg(err), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal title={editing ? `Edit ${user.name}` : `Add ${role}`} onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Full name"><input value={f.name} onChange={set('name')} required minLength={2} /></Field>
        <Field label="Email"><input type="email" value={f.email} onChange={set('email')} required /></Field>
        <Field label={editing ? 'New password' : 'Password'} hint={editing ? 'Leave blank to keep the current password.' : 'At least 8 characters, with a letter and a number.'}>
          <input type="password" value={f.password} onChange={set('password')} required={!editing} minLength={8} autoComplete="new-password" />
        </Field>
        {role === 'doctor' && (
          <Field label="Specialization"><input value={f.specialization} onChange={set('specialization')} required minLength={2} /></Field>
        )}
        <div className="row2">
          <Field label="Phone"><input value={f.phone} onChange={set('phone')} inputMode="tel" /></Field>
          <Field label="Gender">
            <select value={f.gender} onChange={set('gender')}>
              <option value="">Not set</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
            </select>
          </Field>
        </div>
        <Field label="Date of birth"><input type="date" value={f.dob} onChange={set('dob')} max={new Date().toLocaleDateString('en-CA')} /></Field>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : `Add ${role}`}</button>
        </div>
      </form>
    </Modal>
  );
}
