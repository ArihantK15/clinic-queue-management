import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api.js';
import { Field } from '../components/ui.jsx';

// Seeded demo accounts, handy for showing each role quickly.
const DEMOS = [
  { label: 'Admin', email: 'admin@clinic.com', password: 'Admin@123' },
  { label: 'Doctor', email: 'asha.rao@clinic.com', password: 'Password1' },
  { label: 'Patient', email: 'rahul@mail.com', password: 'Password1' },
];

export default function Login() {
  const { login } = useAuth();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(form.email.trim(), form.password);
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  }

  return (
    <div className="auth">
      <aside className="auth-side">
        <div className="brand light"><span className="logo">Q</span>ClinicQ</div>
        <div className="auth-ticket" aria-hidden="true">
          <span>Now serving</span>
          <b>14</b>
        </div>
        <p>Book a visit, get a token, and watch the queue move without standing in it.</p>
      </aside>
      <form className="auth-form" onSubmit={submit}>
        <h1>Log in</h1>
        <p className="sub">Patients, doctors and clinic staff use the same sign-in.</p>
        {error && <div className="alert" role="alert">{error}</div>}
        <Field label="Email">
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="email" autoFocus />
        </Field>
        <Field label="Password">
          <input type="password" value={form.password} onChange={set('password')} required autoComplete="current-password" />
        </Field>
        <button className="btn primary block" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        <p className="switch">New patient? <Link to="/register">Create an account</Link></p>

        <div className="demo">
          <span>Demo accounts</span>
          <div>
            {DEMOS.map((d) => (
              <button type="button" key={d.label} className="btn ghost sm" onClick={() => setForm({ email: d.email, password: d.password })}>
                {d.label}
              </button>
            ))}
          </div>
        </div>
      </form>
    </div>
  );
}
