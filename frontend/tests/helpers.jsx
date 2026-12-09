import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../src/App.jsx';
import { AuthProvider } from '../src/auth.jsx';
import { ToastProvider } from '../src/components/ui.jsx';

export const API = 'http://127.0.0.1:4300/api';
export const STRONG = 'Password1';

/** Direct API access, used to arrange test data without going through the UI. */
export async function http(method, path, { token, body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ...json };
}

let counter = 0;
export const uid = () => `${Date.now().toString(36)}${++counter}`;

export async function adminLogin() {
  const r = await http('POST', '/auth/login', { body: { email: 'admin@clinic.com', password: 'Admin@123' } });
  return r.data; // { user, token }
}

export async function makeUser(role = 'patient', extra = {}) {
  const id = uid();
  const body = {
    name: `${role === 'doctor' ? 'Dr' : 'Pat'} ${id}`,
    email: `${role}${id}@ui.test`,
    password: STRONG,
    role,
    ...(role === 'doctor' ? { specialization: 'General Physician' } : {}),
    ...extra,
  };
  const r = await http('POST', '/auth/register', { body });
  if (r.status !== 201) throw new Error(`makeUser failed: ${JSON.stringify(r)}`);
  return { ...r.data, email: body.email, password: body.password, name: body.name };
}

export const dayStr = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toLocaleDateString('en-CA');
};

export async function book(patient, doctor, date = dayStr(1), reason = 'Test visit') {
  const r = await http('POST', '/appointments', {
    token: patient.token,
    body: { doctor_id: doctor.user.id, appointment_date: date, reason },
  });
  if (r.status !== 201) throw new Error(`book failed: ${JSON.stringify(r)}`);
  return r.data;
}

/** Renders the whole app at a route, optionally already signed in with a token. */
export function renderApp(path = '/login', { token } = {}) {
  if (token) localStorage.setItem('token', token);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}
