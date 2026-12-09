import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { addDays, errMsg, fmtDate, today } from '../api.js';
import { Badge, Empty, Field, Modal, Pager, Token, useToast } from './ui.jsx';

const STATUSES = [
  ['booked', 'Waiting'],
  ['in_progress', 'With doctor'],
  ['completed', 'Done'],
  ['cancelled', 'Cancelled'],
];

/** Admin view of every appointment: filter, book for a patient, reschedule, change status, delete. */
export default function AppointmentManager() {
  const { call } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [date, setDate] = useState('');
  const [modal, setModal] = useState(null); // {mode:'book'} | {mode:'edit', appt}

  const load = useCallback(() => {
    const qs = new URLSearchParams({ page, limit: 10 });
    if (status) qs.set('status', status);
    if (date) qs.set('date', date);
    return call(`/appointments?${qs}`)
      .then((r) => {
        setRows(r.data);
        setMeta(r.meta);
      })
      .catch((e) => toast(errMsg(e), 'error'));
  }, [call, page, status, date, toast]);
  useEffect(() => {
    load();
  }, [load]);

  async function remove(a) {
    if (!window.confirm(`Delete token ${a.queue_number} for ${a.patient_name}? This cannot be undone.`)) return;
    try {
      await call(`/appointments/${a.id}`, { method: 'DELETE' });
      toast('Appointment deleted');
      load();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  }

  return (
    <section className="panel flush">
      <div className="toolbar">
        <select value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }} aria-label="Filter by status">
          <option value="">All statuses</option>
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input type="date" value={date} onChange={(e) => { setPage(1); setDate(e.target.value); }} aria-label="Filter by date" />
        {(status || date) && <button className="btn ghost sm" onClick={() => { setStatus(''); setDate(''); setPage(1); }}>Clear filters</button>}
        <span className="grow" />
        <button className="btn primary" onClick={() => setModal({ mode: 'book' })}>Book for a patient</button>
      </div>

      {rows.length === 0 ? (
        <Empty title="No appointments match" hint="Change the filters, or book one for a patient." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Token</th><th>Date</th><th>Patient</th><th>Doctor</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td><Token n={a.queue_number} /></td>
                  <td>{fmtDate(a.appointment_date)}</td>
                  <td>{a.patient_name}</td>
                  <td>{a.doctor_name}<small className="muted block">{a.specialization}</small></td>
                  <td><Badge status={a.status} /></td>
                  <td className="actions">
                    <button className="btn ghost sm" onClick={() => setModal({ mode: 'edit', appt: a })}>Edit</button>
                    <button className="btn danger sm" onClick={() => remove(a)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={meta} page={page} setPage={setPage} />

      {modal?.mode === 'book' && <BookForm onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
      {modal?.mode === 'edit' && <EditForm appt={modal.appt} onClose={() => setModal(null)} onSaved={() => { setModal(null); load(); }} />}
    </section>
  );
}

function BookForm({ onClose, onSaved }) {
  const { call } = useAuth();
  const toast = useToast();
  const [patients, setPatients] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [f, setF] = useState({ patient_id: '', doctor_id: '', appointment_date: today(), reason: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([call('/patients?limit=100'), call('/doctors?limit=100')])
      .then(([p, d]) => {
        setPatients(p.data.filter((x) => x.is_active));
        setDoctors(d.data.filter((x) => x.is_active));
      })
      .catch((e) => toast(errMsg(e), 'error'));
  }, [call, toast]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const body = { patient_id: Number(f.patient_id), doctor_id: Number(f.doctor_id), appointment_date: f.appointment_date };
    if (f.reason.trim()) body.reason = f.reason.trim();
    try {
      const r = await call('/appointments', { method: 'POST', body });
      toast(r.message);
      onSaved();
    } catch (err) {
      toast(errMsg(err), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal title="Book for a patient" onClose={onClose}>
      <form onSubmit={save}>
        <Field label="Patient">
          <select value={f.patient_id} onChange={(e) => setF({ ...f, patient_id: e.target.value })} required>
            <option value="" disabled>Choose a patient</option>
            {patients.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.email}</option>)}
          </select>
        </Field>
        <Field label="Doctor">
          <select value={f.doctor_id} onChange={(e) => setF({ ...f, doctor_id: e.target.value })} required>
            <option value="" disabled>Choose a doctor</option>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.specialization}</option>)}
          </select>
        </Field>
        <Field label="Date"><input type="date" value={f.appointment_date} min={today()} max={addDays(90)} onChange={(e) => setF({ ...f, appointment_date: e.target.value })} required /></Field>
        <Field label="Reason (optional)"><textarea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={500} /></Field>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Booking…' : 'Book appointment'}</button>
        </div>
      </form>
    </Modal>
  );
}

function EditForm({ appt, onClose, onSaved }) {
  const { call } = useAuth();
  const toast = useToast();
  const [doctors, setDoctors] = useState([]);
  const [f, setF] = useState({ doctor_id: String(appt.doctor_id), appointment_date: appt.appointment_date, status: appt.status, reason: appt.reason || '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    call('/doctors?limit=100').then((d) => setDoctors(d.data)).catch((e) => toast(errMsg(e), 'error'));
  }, [call, toast]);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    const body = {};
    if (Number(f.doctor_id) !== appt.doctor_id) body.doctor_id = Number(f.doctor_id);
    if (f.appointment_date !== appt.appointment_date) body.appointment_date = f.appointment_date;
    if (f.status !== appt.status) body.status = f.status;
    if (f.reason.trim() && f.reason.trim() !== (appt.reason || '')) body.reason = f.reason.trim();
    if (!Object.keys(body).length) return onClose();
    try {
      await call(`/appointments/${appt.id}`, { method: 'PUT', body });
      toast('Appointment updated');
      onSaved();
    } catch (err) {
      toast(errMsg(err), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal title={`Edit token ${appt.queue_number}: ${appt.patient_name}`} onClose={onClose}>
      <form onSubmit={save}>
        <p className="muted">Changing the doctor or date gives the patient a new token for that day.</p>
        <Field label="Doctor">
          <select value={f.doctor_id} onChange={(e) => setF({ ...f, doctor_id: e.target.value })}>
            {doctors.map((d) => <option key={d.id} value={d.id}>{d.name} · {d.specialization}</option>)}
          </select>
        </Field>
        <div className="row2">
          <Field label="Date"><input type="date" value={f.appointment_date} onChange={(e) => setF({ ...f, appointment_date: e.target.value })} required /></Field>
          <Field label="Status">
            <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Reason"><textarea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={500} /></Field>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </form>
    </Modal>
  );
}
