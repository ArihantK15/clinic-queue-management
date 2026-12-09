import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { errMsg, fmtDate, today } from '../api.js';
import { Badge, Empty, Pager, Token, useToast } from '../components/ui.jsx';

export default function DoctorDashboard() {
  const [tab, setTab] = useState('queue');
  return (
    <>
      <h1 className="page-title">Doctor dashboard</h1>
      <nav className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'queue'} className={tab === 'queue' ? 'on' : ''} onClick={() => setTab('queue')}>Queue</button>
        <button role="tab" aria-selected={tab === 'patients'} className={tab === 'patients' ? 'on' : ''} onClick={() => setTab('patients')}>Patients</button>
      </nav>
      {tab === 'queue' ? <QueueTab /> : <PatientsTab />}
    </>
  );
}

function QueueTab() {
  const { call } = useAuth();
  const toast = useToast();
  const [date, setDate] = useState(today());
  const [rows, setRows] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const r = await call(`/appointments?date=${date}&limit=100`);
    setRows([...r.data].sort((a, b) => a.queue_number - b.queue_number));
    setLoaded(true);
  }, [call, date]);

  useEffect(() => {
    setLoaded(false);
    load().catch((e) => toast(errMsg(e), 'error'));
    const t = setInterval(() => load().catch(() => {}), 8000);
    return () => clearInterval(t);
  }, [load, toast]);

  async function setStatus(a, status, msg) {
    try {
      await call(`/appointments/${a.id}/status`, { method: 'PATCH', body: { status } });
      toast(msg);
      load();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  }

  async function remove(a) {
    if (!window.confirm(`Remove token ${a.queue_number} (${a.patient_name}) from the list? This cannot be undone.`)) return;
    try {
      await call(`/appointments/${a.id}`, { method: 'DELETE' });
      toast('Appointment removed');
      load();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  }

  const serving = rows.find((r) => r.status === 'in_progress');
  const waiting = rows.filter((r) => r.status === 'booked').length;
  const done = rows.filter((r) => r.status === 'completed').length;

  return (
    <>
      <div className="strip">
        <div className="strip-board">
          <span>Now serving</span>
          <b>{serving ? serving.queue_number : '–'}</b>
        </div>
        <div className="strip-stat"><b>{waiting}</b><span>waiting</span></div>
        <div className="strip-stat"><b>{done}</b><span>seen</span></div>
        <label className="strip-date">
          <span>Date</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </label>
      </div>

      <section className="panel flush">
        {!loaded ? (
          <Empty title="Loading the queue…" />
        ) : rows.length === 0 ? (
          <Empty title={`No appointments on ${fmtDate(date)}`} hint="Patients who book you for this day will appear here in token order." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Token</th><th>Patient</th><th>Reason</th><th>Status</th><th></th></tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id} className={a.status === 'in_progress' ? 'hot' : ''}>
                    <td><Token n={a.queue_number} /></td>
                    <td>{a.patient_name}</td>
                    <td className="muted">{a.reason || 'Not given'}</td>
                    <td><Badge status={a.status} /></td>
                    <td className="actions">
                      {a.status === 'booked' && (
                        <button className="btn primary sm" disabled={Boolean(serving)} title={serving ? 'Finish the current patient first' : ''} onClick={() => setStatus(a, 'in_progress', `Token ${a.queue_number} called in`)}>
                          Call in
                        </button>
                      )}
                      {a.status === 'in_progress' && (
                        <button className="btn primary sm" onClick={() => setStatus(a, 'completed', `Token ${a.queue_number} completed`)}>Complete</button>
                      )}
                      {['booked', 'in_progress'].includes(a.status) && (
                        <button className="btn ghost sm" onClick={() => setStatus(a, 'cancelled', `Token ${a.queue_number} cancelled`)}>Cancel</button>
                      )}
                      <button className="btn danger sm" onClick={() => remove(a)}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function PatientsTab() {
  const { call } = useAuth();
  const toast = useToast();
  const [rows, setRows] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    call(`/patients?page=${page}&limit=10${q ? `&search=${encodeURIComponent(q)}` : ''}`)
      .then((r) => {
        setRows(r.data);
        setMeta(r.meta);
      })
      .catch((e) => toast(errMsg(e), 'error'));
  }, [call, page, q, toast]);

  return (
    <section className="panel flush">
      <form className="toolbar" onSubmit={(e) => { e.preventDefault(); setPage(1); setQ(search.trim()); }}>
        <input type="search" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn ghost">Search</button>
        <span className="muted">View only. Patient records are managed by the clinic admin.</span>
      </form>
      {rows.length === 0 ? (
        <Empty title="No patients found" hint={q ? 'Try a different name or email.' : undefined} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Gender</th><th>Born</th></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td><td>{p.email}</td><td>{p.phone || '–'}</td><td>{p.gender || '–'}</td><td>{p.dob || '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pager meta={meta} page={page} setPage={setPage} />
    </section>
  );
}
