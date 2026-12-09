import { describe, expect, test } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { STRONG, adminLogin, http, makeUser, renderApp, uid } from './helpers.jsx';

const fillLogin = async (u, email, password) => {
  await u.clear(screen.getByLabelText('Email'));
  await u.type(screen.getByLabelText('Email'), email);
  await u.type(screen.getByLabelText('Password'), password);
};

describe('login page', () => {
  test('shows the form and the demo account shortcuts', () => {
    renderApp('/login');
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Admin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Doctor' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Patient' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/register');
  });

  test('demo buttons fill in the credentials', async () => {
    const u = userEvent.setup();
    renderApp('/login');
    await u.click(screen.getByRole('button', { name: 'Admin' }));
    expect(screen.getByLabelText('Email')).toHaveValue('admin@clinic.com');
    expect(screen.getByLabelText('Password')).toHaveValue('Admin@123');
    await u.click(screen.getByRole('button', { name: 'Patient' }));
    expect(screen.getByLabelText('Email')).toHaveValue('rahul@mail.com');
  });

  test('wrong password shows an error and stays on the page', async () => {
    const u = userEvent.setup();
    renderApp('/login');
    await fillLogin(u, 'admin@clinic.com', 'WrongPass1');
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
    expect(screen.getByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
    // the button is usable again so the person can retry
    expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  test('unknown email gives the same message (no account enumeration)', async () => {
    const u = userEvent.setup();
    renderApp('/login');
    await fillLogin(u, 'nobody@nowhere.test', 'Whatever1');
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });

  test('admin lands on the admin dashboard', async () => {
    const u = userEvent.setup();
    renderApp('/login');
    await fillLogin(u, 'admin@clinic.com', 'Admin@123');
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Clinic admin' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeTruthy();
    expect(screen.getByText('System Admin')).toBeInTheDocument();
  });

  test('doctor lands on the doctor dashboard', async () => {
    const doc = await makeUser('doctor');
    const u = userEvent.setup();
    renderApp('/login');
    await fillLogin(u, doc.email, doc.password);
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Doctor dashboard' })).toBeInTheDocument();
  });

  test('patient lands on their own dashboard with a greeting', async () => {
    const pat = await makeUser('patient', { name: 'Sanjay Kumar' });
    const u = userEvent.setup();
    renderApp('/login');
    await fillLogin(u, pat.email, pat.password);
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Hello, Sanjay' })).toBeInTheDocument();
  });

  test('email is case-insensitive and whitespace-tolerant', async () => {
    const pat = await makeUser('patient');
    const u = userEvent.setup();
    renderApp('/login');
    await fillLogin(u, `  ${pat.email.toUpperCase()}`, pat.password);
    await u.click(screen.getByRole('button', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: /Hello,/ })).toBeInTheDocument();
  });
});

describe('registration', () => {
  test('a new patient can register and is signed in straight away', async () => {
    const u = userEvent.setup();
    renderApp('/register');
    expect(screen.queryByLabelText('Specialization')).not.toBeInTheDocument();
    await u.type(screen.getByLabelText('Full name'), 'Anita Desai');
    await u.type(screen.getByLabelText('Email'), `anita${uid()}@ui.test`);
    await u.type(screen.getByLabelText(/^Password/), STRONG);
    await u.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Hello, Anita' })).toBeInTheDocument();
  });

  test('choosing doctor reveals the required specialization field', async () => {
    const u = userEvent.setup();
    renderApp('/register');
    await u.click(screen.getByRole('radio', { name: 'I am a doctor' }));
    const spec = screen.getByLabelText('Specialization');
    expect(spec).toBeRequired();
    await u.type(screen.getByLabelText('Full name'), 'Ravi Menon');
    await u.type(screen.getByLabelText('Email'), `ravi${uid()}@ui.test`);
    await u.type(screen.getByLabelText(/^Password/), STRONG);
    await u.type(spec, 'Orthopedics');
    await u.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('heading', { name: 'Doctor dashboard' })).toBeInTheDocument();
    // switching back hides it again
  });

  test('the server rejects a password with no number and the message is shown', async () => {
    const u = userEvent.setup();
    renderApp('/register');
    await u.type(screen.getByLabelText('Full name'), 'Weak Pass');
    await u.type(screen.getByLabelText('Email'), `weak${uid()}@ui.test`);
    await u.type(screen.getByLabelText(/^Password/), 'abcdefgh');
    await u.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Password must contain a number/);
    expect(screen.getByRole('button', { name: 'Create account' })).toBeEnabled();
  });

  test('an email that is already registered is refused', async () => {
    const existing = await makeUser('patient');
    const u = userEvent.setup();
    renderApp('/register');
    await u.type(screen.getByLabelText('Full name'), 'Copy Cat');
    await u.type(screen.getByLabelText('Email'), existing.email);
    await u.type(screen.getByLabelText(/^Password/), STRONG);
    await u.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered');
  });

  test('there is no way to register as admin from the form', () => {
    renderApp('/register');
    const group = screen.getByRole('radiogroup', { name: 'Account type' });
    expect(within(group).queryByText(/admin/i)).not.toBeInTheDocument();
    expect(within(group).getAllByRole('radio')).toHaveLength(2);
  });

  test('link back to login works', async () => {
    const u = userEvent.setup();
    renderApp('/register');
    await u.click(screen.getByRole('link', { name: 'Log in' }));
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });
});

describe('route guards and sessions', () => {
  test('logged-out visitors are sent to the login page from every dashboard URL', async () => {
    for (const path of ['/patient', '/doctor', '/admin', '/', '/nonsense']) {
      const { unmount } = renderApp(path);
      expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
      unmount();
    }
  });

  test('each role is redirected away from the other roles dashboards', async () => {
    const pat = await makeUser('patient');
    const doc = await makeUser('doctor');
    const admin = await adminLogin();

    let r = renderApp('/admin', { token: pat.token });
    expect(await screen.findByRole('heading', { name: /Hello,/ })).toBeInTheDocument();
    r.unmount();

    r = renderApp('/doctor', { token: pat.token });
    expect(await screen.findByRole('heading', { name: /Hello,/ })).toBeInTheDocument();
    r.unmount();

    r = renderApp('/patient', { token: doc.token });
    expect(await screen.findByRole('heading', { name: 'Doctor dashboard' })).toBeInTheDocument();
    r.unmount();

    r = renderApp('/admin', { token: doc.token });
    expect(await screen.findByRole('heading', { name: 'Doctor dashboard' })).toBeInTheDocument();
    r.unmount();

    r = renderApp('/patient', { token: admin.token });
    expect(await screen.findByRole('heading', { name: 'Clinic admin' })).toBeInTheDocument();
    r.unmount();
  });

  test('a logged-in person visiting /login or /register is sent to their dashboard', async () => {
    const pat = await makeUser('patient');
    for (const path of ['/login', '/register']) {
      const { unmount } = renderApp(path, { token: pat.token });
      expect(await screen.findByRole('heading', { name: /Hello,/ })).toBeInTheDocument();
      unmount();
    }
  });

  test('a saved session is restored on page load (no login needed)', async () => {
    const doc = await makeUser('doctor');
    renderApp('/', { token: doc.token });
    expect(await screen.findByRole('heading', { name: 'Doctor dashboard' })).toBeInTheDocument();
    expect(screen.getByText(doc.name)).toBeInTheDocument();
  });

  test('a corrupt or expired saved token is discarded and the login page shown', async () => {
    renderApp('/patient', { token: 'not.a.real.token' });
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });

  test('log out clears the session and returns to login', async () => {
    const u = userEvent.setup();
    const pat = await makeUser('patient');
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    await u.click(screen.getByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });

  test('after logging out, the protected page cannot be reopened', async () => {
    const u = userEvent.setup();
    const pat = await makeUser('patient');
    const first = renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    await u.click(screen.getByRole('button', { name: 'Log out' }));
    await screen.findByRole('heading', { name: 'Log in' });
    first.unmount();
    renderApp('/patient');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
  });

  test('if the account is deactivated mid-session, the next action signs the person out', async () => {
    const u = userEvent.setup();
    const admin = await adminLogin();
    const doc = await makeUser('doctor');
    renderApp('/doctor', { token: doc.token });
    await screen.findByRole('heading', { name: 'Doctor dashboard' });

    await http('PUT', `/users/${doc.user.id}`, { token: admin.token, body: { is_active: false } });

    await u.click(screen.getByRole('tab', { name: 'Patients' }));
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument();
    expect(localStorage.getItem('token')).toBeNull();
  });

  test('role badge in the top bar matches the account', async () => {
    const admin = await adminLogin();
    renderApp('/admin', { token: admin.token });
    await screen.findByRole('heading', { name: 'Clinic admin' });
    const bar = screen.getByRole('banner');
    expect(within(bar).getByText('Admin')).toBeInTheDocument();
    expect(within(bar).getByText('System Admin')).toBeInTheDocument();
  });

  test('server unreachable shows a readable message, not a crash', async () => {
    const u = userEvent.setup();
    const realFetch = globalThis.fetch;
    globalThis.fetch = () => Promise.reject(new TypeError('network down'));
    try {
      renderApp('/login');
      await fillLogin(u, 'admin@clinic.com', 'Admin@123');
      await u.click(screen.getByRole('button', { name: 'Log in' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(/Cannot reach the server/);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
