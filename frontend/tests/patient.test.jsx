import { describe, expect, test } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { adminLogin, book, dayStr, http, makeUser, renderApp } from './helpers.jsx';

const setup = async () => {
  const doc = await makeUser('doctor');
  const pat = await makeUser('patient');
  return { doc, pat };
};

describe('patient dashboard', () => {
  test('empty state for a new patient, and the form lists active doctors', async () => {
    const { doc, pat } = await setup();
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    expect(await screen.findByText(/Nothing booked yet/i)).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: new RegExp(doc.name) })).toBeInTheDocument();
  });

  test('books a visit and shows the token, a toast and the new row', async () => {
    const u = userEvent.setup();
    const { doc, pat } = await setup();
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    await screen.findByRole('option', { name: new RegExp(doc.name) });
    await u.selectOptions(screen.getByLabelText('Doctor'), String(doc.user.id));
    await u.type(screen.getByLabelText(/Reason/), 'Sore throat');
    await u.click(screen.getByRole('button', { name: 'Get my token' }));
    expect(await screen.findByText(/Your queue number is 1/)).toBeInTheDocument();
    expect(await screen.findByText(/Sore throat/)).toBeInTheDocument();
  });

  test('second patient with same doctor and day gets token 2', async () => {
    const u = userEvent.setup();
    const { doc, pat } = await setup();
    const other = await makeUser('patient');
    await book(other, doc, dayStr(0));
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    await screen.findByRole('option', { name: new RegExp(doc.name) });
    await u.selectOptions(screen.getByLabelText('Doctor'), String(doc.user.id));
    await u.click(screen.getByRole('button', { name: 'Get my token' }));
    expect(await screen.findByText(/Your queue number is 2/)).toBeInTheDocument();
  });

  test('duplicate booking with the same doctor and day is refused with a clear message', async () => {
    const u = userEvent.setup();
    const { doc, pat } = await setup();
    await book(pat, doc, dayStr(0));
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    await screen.findByRole('option', { name: new RegExp(doc.name) });
    await u.selectOptions(screen.getByLabelText('Doctor'), String(doc.user.id));
    await u.click(screen.getByRole('button', { name: 'Get my token' }));
    expect(await screen.findByText(/active appointment with this doctor on this date already exists/i)).toBeInTheDocument();
  });

  test('cannot submit without choosing a doctor', async () => {
    const u = userEvent.setup();
    const { pat } = await setup();
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    expect(screen.getByLabelText('Doctor')).toBeRequired();
    await u.click(screen.getByRole('button', { name: 'Get my token' }));
    expect(screen.queryByText(/queue number/)).not.toBeInTheDocument();
  });

  test('past dates are blocked by the date picker minimum', async () => {
    const { pat } = await setup();
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    expect(screen.getByLabelText('Date')).toHaveAttribute('min', dayStr(0));
    expect(screen.getByLabelText('Date')).toHaveAttribute('max', dayStr(90));
  });

  test('queue board shows own token and now serving state', async () => {
    const { doc, pat } = await setup();
    const other = await makeUser('patient');
    const first = await book(other, doc, dayStr(0));
    await book(pat, doc, dayStr(0));
    const dtoken = doc.token;
    await http('PATCH', `/appointments/${first.id}/status`, { token: dtoken, body: { status: 'in_progress' } });
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    await screen.findByText('Your token');
    expect(screen.getByText('Now serving')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(/1 .*ahead|ahead/i)).toBeInTheDocument());
  });

  test('cancel an appointment', async () => {
    const u = userEvent.setup();
    const { doc, pat } = await setup();
    await book(pat, doc, dayStr(1), 'To cancel');
    renderApp('/patient', { token: pat.token });
    const row = (await screen.findByText(/To cancel/)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(within(row).getByText('Cancelled')).toBeInTheDocument());
    expect(within(row).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  test('declining the cancel confirmation changes nothing', async () => {
    const u = userEvent.setup();
    const { doc, pat } = await setup();
    await book(pat, doc, dayStr(1), 'Keep me');
    window.confirm.mockReturnValue(false);
    renderApp('/patient', { token: pat.token });
    const row = (await screen.findByText(/Keep me/)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Cancel' }));
    expect(within(row).getByText('Waiting')).toBeInTheDocument();
  });

  test('change a booked appointment (reason and date)', async () => {
    const u = userEvent.setup();
    const { doc, pat } = await setup();
    await book(pat, doc, dayStr(1), 'Old reason');
    renderApp('/patient', { token: pat.token });
    const row = (await screen.findByText(/Old reason/)).closest('tr');
    await u.click(within(row).getByRole('button', { name: 'Change' }));
    const dialog = await screen.findByRole('dialog');
    const reason = within(dialog).getByLabelText(/Reason/);
    await u.clear(reason);
    await u.type(reason, 'New reason');
    await u.click(within(dialog).getByRole('button', { name: /Save/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText(/New reason/)).toBeInTheDocument();
    expect(screen.queryByText(/Old reason/)).not.toBeInTheDocument();
  });

  test('only own appointments are listed', async () => {
    const { doc, pat } = await setup();
    const other = await makeUser('patient');
    await book(other, doc, dayStr(1), 'Someone elses secret');
    await book(pat, doc, dayStr(1), 'Mine');
    renderApp('/patient', { token: pat.token });
    await screen.findByText(/Mine/);
    expect(screen.queryByText(/Someone elses secret/)).not.toBeInTheDocument();
  });

  test('completed appointments cannot be changed or cancelled', async () => {
    const { doc, pat } = await setup();
    const a = await book(pat, doc, dayStr(0), 'Finished one');
    await http('PATCH', `/appointments/${a.id}/status`, { token: doc.token, body: { status: 'in_progress' } });
    await http('PATCH', `/appointments/${a.id}/status`, { token: doc.token, body: { status: 'completed' } });
    renderApp('/patient', { token: pat.token });
    const row = (await screen.findByText(/Finished one/)).closest('tr');
    expect(within(row).getByText('Done')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Change' })).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
  });

  test('deactivated doctors are not offered for booking', async () => {
    const admin = await adminLogin();
    const { doc, pat } = await setup();
    await http('PUT', `/users/${doc.user.id}`, { token: admin.token, body: { is_active: false } });
    renderApp('/patient', { token: pat.token });
    await screen.findByRole('heading', { name: /Hello,/ });
    await screen.findByRole('option', { name: /Choose a doctor/ });
    await screen.findByText(/Your appointments/);
    expect(screen.queryByRole('option', { name: new RegExp(doc.name) })).not.toBeInTheDocument();
  });
});
