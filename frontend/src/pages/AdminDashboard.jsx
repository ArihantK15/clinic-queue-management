import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api.js';
import { useToast } from '../components/ui.jsx';
import UserManager from '../components/UserManager.jsx';
import AppointmentManager from '../components/AppointmentManager.jsx';

const TABS = [
  ['overview', 'Overview'],
  ['appointments', 'Appointments'],
  ['doctors', 'Doctors'],
  ['patients', 'Patients'],
];

export default function AdminDashboard() {
  const [tab, setTab] = useState('overview');
  return (
    <>
      <h1 className="page-title">Clinic admin</h1>
      <nav className="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      {tab === 'overview' && <Overview />}
      {tab === 'appointments' && <AppointmentManager />}
      {tab === 'doctors' && <UserManager role="doctor" />}
      {tab === 'patients' && <UserManager role="patient" />}
    </>
  );
}

function Overview() {
  const { call } = useAuth();
  const toast = useToast();
  const [s, setS] = useState(null);

  const load = useCallback(() => call('/admin/stats').then((r) => setS(r.data)), [call]);
  useEffect(() => {
    load().catch((e) => toast(errMsg(e), 'error'));
  }, [load, toast]);

  if (!s) return <div className="muted">Loading the numbers…</div>;
  const st = s.appointments.by_status;
  const cards = [
    ['Appointments today', s.appointments.today],
    ['Waiting', st.booked],
    ['With a doctor', st.in_progress],
    ['Completed', st.completed],
    ['Cancelled', st.cancelled],
    ['Doctors', s.users.doctor],
    ['Patients', s.users.patient],
    ['Admins', s.users.admin],
  ];
  return (
    <div className="stats">
      {cards.map(([label, n]) => (
        <div className="stat" key={label}>
          <b>{n}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
