import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { errMsg } from '../api.js';
import { Field } from '../components/ui.jsx';

export default function Register() {
  const { register } = useAuth();
  const [form, setForm] = useState({ role: 'patient', name: '', email: '', password: '', phone: '', specialization: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    const body = { role: form.role, name: form.name.trim(), email: form.email.trim(), password: form.password };
    if (form.phone.trim()) body.phone = form.phone.trim();
    if (form.role === 'doctor') body.specialization = form.specialization.trim();
    try {
      await register(body);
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
          <span>Your token</span>
          <b>07</b>
        </div>
        <p>One account to book appointments, see your place in line and keep your visits in one list.</p>
      </aside>
      <form className="auth-form" onSubmit={submit}>
        <h1>Create your account</h1>
        <p className="sub">It takes under a minute.</p>
        {error && <div className="alert" role="alert">{error}</div>}

        <div className="segmented" role="radiogroup" aria-label="Account type">
          {['patient', 'doctor'].map((r) => (
            <button type="button" key={r} role="radio" aria-checked={form.role === r} className={form.role === r ? 'on' : ''} onClick={() => setForm({ ...form, role: r })}>
              I am a {r}
            </button>
          ))}
        </div>

        <Field label="Full name"><input value={form.name} onChange={set('name')} required minLength={2} autoComplete="name" /></Field>
        <Field label="Email"><input type="email" value={form.email} onChange={set('email')} required autoComplete="email" /></Field>
        <Field label="Password" hint="At least 8 characters, with a letter and a number.">
          <input type="password" value={form.password} onChange={set('password')} required minLength={8} autoComplete="new-password" />
        </Field>
        <Field label="Phone (optional)"><input value={form.phone} onChange={set('phone')} inputMode="tel" autoComplete="tel" /></Field>
        {form.role === 'doctor' && (
          <Field label="Specialization"><input value={form.specialization} onChange={set('specialization')} required minLength={2} placeholder="e.g. General Physician" /></Field>
        )}

        <button className="btn primary block" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        <p className="switch">Already registered? <Link to="/login">Log in</Link></p>
      </form>
    </div>
  );
}
