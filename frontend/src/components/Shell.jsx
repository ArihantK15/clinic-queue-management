import { useAuth } from '../auth.jsx';

const ROLE_LABEL = { patient: 'Patient', doctor: 'Doctor', admin: 'Admin' };

export default function Shell({ children }) {
  const { user, logout } = useAuth();
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="logo">Q</span>ClinicQ</div>
        <div className="who">
          <span className="who-name">{user.name}</span>
          <span className={`role ${user.role}`}>{ROLE_LABEL[user.role]}</span>
          <button className="btn ghost sm" onClick={logout}>Log out</button>
        </div>
      </header>
      <main className="container">{children}</main>
    </div>
  );
}
