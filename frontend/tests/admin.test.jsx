import { describe, expect, test } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { adminLogin, book, dayStr, http, makeUser, renderApp, uid } from './helpers.jsx';

async function openAdmin(tab) {
  const admin = await adminLogin();
  renderApp('/admin', { token: admin.token });
  await screen.findByRole('heading', { name: 'Clinic admin' });
  if (tab) await userEvent.setup().click(screen.getByRole('tab', { name: tab }));
  return admin;
}

async function searchFor(u, text) {
  const box = await screen.findByPlaceholderText(/Search by name/);
  await u.clear(box);
  await u.type(box, text);
  await u.click(screen.getByRole('button', { name: 'Search' }));
}

describe('admin overview', () => {
  test('shows every stat tile with numbers', async () => {
    await openAdmin();
    await screen.findByText('Appointments today');
    const tiles = document.querySelectorAll('.stat');
    const labels = [...tiles].map((t) => t.querySelector('span').textContent);
    expect(labels).toEqual(['Appointments today', 'Waiting', 'With a doctor', 'Completed', 'Cancelled', 'Doctors', 'Patients', 'Admins']);
    for (const t of tiles) expect(t.querySelector('b').textContent).toMatch(/^\d+$/);
    const admins = screen.getByText('Admins').previousSibling;
    expect(Number(admins.textContent)).toBeGreaterThanOrEqual(1);
  });

  test('stats reflect a new booking', async () => {
    const doc = await makeUser('doctor');
    const pat = await makeUser('patient');
    await openAdmin();
    const read = async () => Number((await screen.findByText('Appointments today')).previousSibling.textContent);
    const before = await read();
    const admin = await adminLogin();
    const { status } = await http('GET', '/admin/stats', { token: admin.token });
    expect(status).toBe(200);
    await book(pat, doc, dayStr(0));
    const fresh = await http('GET', '/admin/stats', { token: admin.token });
    expect(fresh.data.appointments.today).toBe(before + 1);
  });

  test('tab switching shows the right section', async () => {
    const u = userEvent.setup();
    await openAdmin();
    for (const t of ['Appointments', 'Doctors', 'Patients', 'Overview']) {
      await u.click(screen.getByRole('tab', { name: t }));
      expect(screen.getByRole('tab', { name: t })).toHaveAttribute('aria-selected', 'true');
    }
  });
});

describe.each([['Doctors', 'doctor'], ['Patients', 'patient']])('admin %s manager', (tab, role) => {
  test('add: validation errors from the server are shown, success adds the row', async () => {
    const u = userEvent.setup();
    await openAdmin(tab);
    await u.click(await screen.findByRole('button', { name: `Add ${role}` }));
    const dialog = await screen.findByRole('dialog');

    // weak password rejected by the API
    const id = uid();
    const email = `new${id}@ui.test`;
    await u.type(within(dialog).getByLabelText('Full name'), `New Person ${id}`);
    await u.type(within(dialog).getByLabelText('Email'), email);
    await u.type(within(dialog).getByLabelText(/^Password/), 'alllowercase');
    if (role === 'doctor') await u.type(within(dialog).getByLabelText('Specialization'), 'Pediatrics');
    await u.click(within(dialog).getByRole('button', { name: `Add ${role}` }));
    expect(await screen.findByText(/Password must contain a number/)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument(); // stays open so nothing typed is lost
    expect(within(dialog).getByLabelText('Full name')).toHaveValue(`New Person ${id}`);

    // fix and resubmit
    const pw = within(dialog).getByLabelText(/^Password/);
    await u.clear(pw);
    await u.type(pw, 'Password1');
    await u.click(within(dialog).getByRole('button', { name: `Add ${role}` }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await searchFor(u, id);
    expect(await screen.findByText(`New Person ${id}`)).toBeInTheDocument();
  });

  test('add: duplicate email is refused', async () => {
    const u = userEvent.setup();
    const existing = await makeUser(role);
    await openAdmin(tab);
    await u.click(await screen.findByRole('button', { name: `Add ${role}` }));
    const dialog = await screen.findByRole('dialog');
    await u.type(within(dialog).getByLabelText('Full name'), 'Dup Person');
    await u.type(within(dialog).getByLabelText('Email'), existing.email);
    await u.type(within(dialog).getByLabelText(/^Password/), 'Password1');
    if (role === 'doctor') await u.type(within(dialog).getByLabelText('Specialization'), 'Any');
    await u.click(within(dialog).getByRole('button', { name: `Add ${role}` }));
    expect(await screen.findByText(/already registered|already exists/i)).toBeInTheDocument();
  });

  test('edit: changes name and persists to the server', async () => {
    const u = userEvent.setup();
    const target = await makeUser(role);
    await openAdmin(tab);
    await searchFor(u, target.name);
    const row = (await screen.findByText(target.email)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText('Full name');
    await u.clear(name);
    await u.type(name, `Renamed ${target.name}`);
    await u.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(`Renamed ${target.name}`)).toBeInTheDocument();
    const admin = await adminLogin();
    const check = await http('GET', `/${role}s/${target.user.id}`, { token: admin.token });
    expect(check.data.name).toBe(`Renamed ${target.name}`);
  });

  test('edit: password is optional and blank keeps the old one', async () => {
    const u = userEvent.setup();
    const target = await makeUser(role);
    await openAdmin(tab);
    await searchFor(u, target.name);
    const row = (await screen.findByText(target.email)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/^New password/)).not.toBeRequired();
    await u.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const login = await http('POST', '/auth/login', { body: { email: target.email, password: target.password } });
    expect(login.status).toBe(200);
  });

  test('deactivate then reactivate; deactivated user cannot log in', async () => {
    const u = userEvent.setup();
    const target = await makeUser(role);
    await openAdmin(tab);
    await searchFor(u, target.name);
    const row = (await screen.findByText(target.email)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(within(row).getByText('Deactivated')).toBeInTheDocument());
    let login = await http('POST', '/auth/login', { body: { email: target.email, password: target.password } });
    expect(login.status).toBeGreaterThanOrEqual(400);
    await u.click(within(row).getByRole('button', { name: 'Reactivate' }));
    await waitFor(() => expect(within(row).getByText('Active')).toBeInTheDocument());
    login = await http('POST', '/auth/login', { body: { email: target.email, password: target.password } });
    expect(login.status).toBe(200);
  });

  test('delete removes the user after confirmation', async () => {
    const u = userEvent.setup();
    const target = await makeUser(role);
    await openAdmin(tab);
    await searchFor(u, target.name);
    const row = (await screen.findByText(target.email)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Delete' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining(target.name));
    await waitFor(() => expect(screen.queryByText(target.email)).not.toBeInTheDocument());
    const admin = await adminLogin();
    const check = await http('GET', `/${role}s/${target.user.id}`, { token: admin.token });
    expect(check.status).toBe(404);
  });

  test('declining the delete confirmation keeps the user', async () => {
    const u = userEvent.setup();
    const target = await makeUser(role);
    window.confirm.mockReturnValue(false);
    await openAdmin(tab);
    await searchFor(u, target.name);
    const row = (await screen.findByText(target.email)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Delete' }));
    expect(screen.getByText(target.email)).toBeInTheDocument();
  });

  test('search with no match shows the empty state', async () => {
    const u = userEvent.setup();
    await openAdmin(tab);
    await searchFor(u, 'zzzznomatchzzzz');
    expect(await screen.findByText(`No ${role}s found`)).toBeInTheDocument();
  });

  test('cancel closes the form without saving', async () => {
    const u = userEvent.setup();
    await openAdmin(tab);
    await u.click(await screen.findByRole('button', { name: `Add ${role}` }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('pagination works when there are more than 10 users', async () => {
    const u = userEvent.setup();
    // make sure there are at least 11
    const admin = await adminLogin();
    const list = await http('GET', `/${role}s?limit=1`, { token: admin.token });
    for (let i = list.meta.total; i < 11; i++) await makeUser(role);
    await openAdmin(tab);
    await screen.findAllByRole('row');
    const next = await screen.findByRole('button', { name: /Next/ });
    expect(next).toBeEnabled();
    await u.click(next);
    await screen.findByText(/Page 2/);
    await u.click(screen.getByRole('button', { name: /Previous|Prev/ }));
    await screen.findByText(/Page 1/);
  });
});

describe('admin appointments', () => {
  test('lists everyone appointments and filters by status', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    const p1 = await makeUser('patient', { name: 'Filter Alpha' });
    const p2 = await makeUser('patient', { name: 'Filter Beta' });
    await book(p1, doc, dayStr(3));
    const b = await book(p2, doc, dayStr(3));
    await http('PATCH', `/appointments/${b.id}/status`, { token: p2.token, body: { status: 'cancelled' } });
    await openAdmin('Appointments');
    const date = await screen.findByLabelText('Filter by date');
    fireEvent.change(date, { target: { value: dayStr(3) } });
    expect(await screen.findByText('Filter Alpha')).toBeInTheDocument();
    expect(screen.getByText('Filter Beta')).toBeInTheDocument();
    await u.selectOptions(screen.getByLabelText('Filter by status'), 'cancelled');
    await waitFor(() => expect(screen.queryByText('Filter Alpha')).not.toBeInTheDocument());
    expect(screen.getByText('Filter Beta')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Clear filters' })).not.toBeInTheDocument());
  });

  test('empty filter result shows a message', async () => {
    await openAdmin('Appointments');
    fireEvent.change(await screen.findByLabelText('Filter by date'), { target: { value: dayStr(60) } });
    expect(await screen.findByText('No appointments match')).toBeInTheDocument();
  });

  test('book for a patient', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    const pat = await makeUser('patient', { name: 'Booked By Admin' });
    await openAdmin('Appointments');
    await u.click(await screen.findByRole('button', { name: 'Book for a patient' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: new RegExp(pat.email) });
    await u.selectOptions(within(dialog).getByLabelText('Patient'), String(pat.user.id));
    await u.selectOptions(within(dialog).getByLabelText('Doctor'), String(doc.user.id));
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: dayStr(5) } });
    await u.click(within(dialog).getByRole('button', { name: 'Book appointment' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const admin = await adminLogin();
    const list = await http('GET', `/appointments?date=${dayStr(5)}&limit=100`, { token: admin.token });
    expect(list.data.some((a) => a.patient_id === pat.user.id && a.doctor_id === doc.user.id)).toBe(true);
  });

  test('book for a patient: duplicate is refused and the form stays open', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    const pat = await makeUser('patient');
    await book(pat, doc, dayStr(4));
    await openAdmin('Appointments');
    await u.click(await screen.findByRole('button', { name: 'Book for a patient' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('option', { name: new RegExp(pat.email) });
    await u.selectOptions(within(dialog).getByLabelText('Patient'), String(pat.user.id));
    await u.selectOptions(within(dialog).getByLabelText('Doctor'), String(doc.user.id));
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: dayStr(4) } });
    await u.click(within(dialog).getByRole('button', { name: 'Book appointment' }));
    expect(await screen.findByText(/active appointment with this doctor on this date already exists/i)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test('edit status through the form', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    const pat = await makeUser('patient', { name: 'Status Change Pat' });
    await book(pat, doc, dayStr(6));
    await openAdmin('Appointments');
    fireEvent.change(await screen.findByLabelText('Filter by date'), { target: { value: dayStr(6) } });
    const row = (await screen.findByText('Status Change Pat')).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    await u.selectOptions(within(dialog).getByLabelText('Status'), 'cancelled');
    await u.click(within(dialog).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(within(row).getByText('Cancelled')).toBeInTheDocument());
  });

  test('delete an appointment', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    const pat = await makeUser('patient', { name: 'Delete Me Pat' });
    await book(pat, doc, dayStr(7));
    await openAdmin('Appointments');
    fireEvent.change(await screen.findByLabelText('Filter by date'), { target: { value: dayStr(7) } });
    const row = (await screen.findByText('Delete Me Pat')).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Delete Me Pat')).not.toBeInTheDocument());
  });
});
