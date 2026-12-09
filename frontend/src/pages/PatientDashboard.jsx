import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { addDays, errMsg, fmtDate, today } from '../api.js';
import { Badge, Empty, Field, Modal, Token, useToast } from '../components/ui.jsx';
import QueueBoard from '../components/QueueBoard.jsx';

const ACTIVE = ['booked', 'in_progress'];

export default function PatientDashboard() {
  const { call, user } = useAuth();
  const toast = useToast();
  const [doctors, setDoctors] = useState([]);
  const [appts, setAppts] = useState([]);
  const [form, setForm] = useState({ doctor_id: '', appointment_date: today(), reason: '' });
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState(null);

  const load = useCallback(async () => {
    const [d, a] = await Promise.all([call('/doctors?limit=100'), call('/appointments?limit=100')]);
    setDoctors(d.data);
    setAppts(a.data);
  }, [call]);

  useEffect(() => {
    load().catch((e) => toast(errMsg(e), 'error'));
    const t = setInterval(() => load().catch(() => {}), 10000);
    return () => clearInterval(t);
  }, [load, toast]);

  async function book(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { doctor_id: Number(form.doctor_id), appointment_date: form.appointment_date };
      if (form.reason.trim()) body.reason = form.reason.trim();
      const r = await call('/appointments', { method: 'POST', body });
      toast(r.message);
      setForm((f) => ({ ...f, reason: '' }));
      await load();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function cancel(a) {
    if (!window.confirm(`Cancel your visit with ${a.doctor_name} on ${fmtDate(a.appointment_date)}?`)) return;
    try {
      await call(`/appointments/${a.id}/status`, { method: 'PATCH', body: { status: 'cancelled' } });
      toast('Appointment cancelled');
      load();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  }

  const upcoming = appts
    .filter((a) => ACTIVE.includes(a.status) && a.appointment_date >= today())
    .sort((a, b) => a.appointment_date.localeCompare(b.appointment_date) || a.queue_number - b.queue_number);
  const next = upcoming[0];
  const history = appts.filter((a) => !upcoming.includes(a));

  return (
    <>
      <h1 className="page-title">Hello, {user.name.split(' ')[0]}</h1>

      <div className="split">
        <div className="col">
          {next ? (
            <QueueBoard appt={next} />
          ) : (
            <section className="board idle">
              <strong>No visit booked</strong>
              <span>Pick a doctor and a date to get your token.</span>
            </section>
          )}

          <section className="panel">
            <h2>Your appointments</h2>
            {appts.length === 0 ? (
              <Empty title="Nothing booked yet" hint="Use the form to book your first visit." />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Token</th><th>Date</th><th>Doctor</th><th>Status</th><th></th></tr>
                  </thead>
                  <tbody>
                    {[...upcoming, ...history].map((a) => (
                      <tr key={a.id}>
                        <td><Token n={a.queue_number} /></td>
                        <td>{fmtDate(a.appointment_date)}</td>
                        <td>
                          {a.doctor_name}
                          <small className="muted block">{a.specialization}{a.reason ? ` · ${a.reason}` : ''}</small>
                        </td>
                        <td><Badge status={a.status} /></td>
                        <td className="actions">
                          {a.status === 'booked' && <button className="btn ghost sm" onClick={() => setEdit(a)}>Change</button>}
                          {ACTIVE.includes(a.status) && <button className="btn danger sm" onClick={() => cancel(a)}>Cancel</button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <aside className="col side">
          <form className="panel" onSubmit={book}>
            <h2>Book a visit</h2>
            <Field label="Doctor">
              <select value={form.doctor_id} onChange={(e) => setForm({ ...form, doctor_id: e.target.value })} required>
                <option value="" disabled>Choose a doctor</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>{d.name} · {d.specialization}</option>
                ))}
              </select>
            </Field>
            <Field label="Date">
              <input type="date" value={form.appointment_date} min={today()} max={addDays(90)} onChange={(e) => setForm({ ...form, appointment_date: e.target.value })} required />
            </Field>
            <Field label="Reason (optional)">
              <textarea rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} maxLength={500} placeholder="What brings you in?" />
            </Field>
            <button className="btn primary block" disabled={busy || !form.doctor_id}>{busy ? 'Booking…' : 'Get my token'}</button>
          </form>
        </aside>
      </div>

      {edit && <EditModal appt={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
    </>
  );
}

function EditModal({ appt, onClose, onSaved }) {
  const { call } = useAuth();
  const toast = useToast();
  const [date, setDate] = useState(appt.appointment_date);
  const [reason, setReason] = useState(appt.reason || '');
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = {};
      if (date !== appt.appointment_date) body.appointment_date = date;
      if (reason.trim() && reason.trim() !== (appt.reason || '')) body.reason = reason.trim();
      if (!Object.keys(body).length) return onClose();
      await call(`/appointments/${appt.id}`, { method: 'PUT', body });
      toast('Appointment updated');
      onSaved();
    } catch (err) {
      toast(errMsg(err), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal title="Change appointment" onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted">Moving to another day gives you a new token for that day.</p>
        <Field label="Date"><input type="date" value={date} min={today()} max={addDays(90)} onChange={(e) => setDate(e.target.value)} required /></Field>
        <Field label="Reason"><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></Field>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Keep as is</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </Modal>
  );
}
