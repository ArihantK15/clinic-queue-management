import { describe, expect, test } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { book, dayStr, http, makeUser, renderApp } from './helpers.jsx';

const rowOf = async (name) => (await screen.findByText(name)).closest('tr');
const stat = (label) => screen.getByText(label).previousSibling;

async function arrange() {
  const doc = await makeUser('doctor');
  const p1 = await makeUser('patient', { name: 'First Patient' });
  const p2 = await makeUser('patient', { name: 'Second Patient' });
  const a1 = await book(p1, doc, dayStr(0), 'Fever');
  const a2 = await book(p2, doc, dayStr(0), 'Cough');
  return { doc, p1, p2, a1, a2 };
}

describe('doctor queue', () => {
  test('empty day shows a helpful message', async () => {
    const doc = await makeUser('doctor');
    renderApp('/doctor', { token: doc.token });
    expect(await screen.findByText(/No appointments on/)).toBeInTheDocument();
    expect(stat('waiting')).toHaveTextContent('0');
    expect(stat('seen')).toHaveTextContent('0');
  });

  test('lists only this doctors appointments, in token order, with counts', async () => {
    const { doc } = await arrange();
    const otherDoc = await makeUser('doctor');
    const stranger = await makeUser('patient', { name: 'Elsewhere Person' });
    await book(stranger, otherDoc, dayStr(0));
    renderApp('/doctor', { token: doc.token });
    await screen.findByText('First Patient');
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('First Patient')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Second Patient')).toBeInTheDocument();
    expect(screen.queryByText('Elsewhere Person')).not.toBeInTheDocument();
    expect(stat('waiting')).toHaveTextContent('2');
    expect(screen.getByText('Fever')).toBeInTheDocument();
  });

  test('call in, then complete: statuses, counters and buttons follow', async () => {
    const u = userEvent.setup();
    await arrange().then(({ doc }) => renderApp('/doctor', { token: doc.token }));
    const r1 = await rowOf('First Patient');
    await u.click(within(r1).getByRole('button', { name: 'Call in' }));
    await screen.findByText('Token 1 called in');
    await waitFor(() => expect(within(r1).getByText('With doctor')).toBeInTheDocument());
    expect(document.querySelector('.strip-board b')).toHaveTextContent('1');

    // the other patient cannot be called while one is being seen
    const r2 = await rowOf('Second Patient');
    expect(within(r2).getByRole('button', { name: 'Call in' })).toBeDisabled();

    await u.click(within(r1).getByRole('button', { name: 'Complete' }));
    await screen.findByText('Token 1 completed');
    await waitFor(() => expect(within(r1).getByText('Done')).toBeInTheDocument());
    expect(stat('seen')).toHaveTextContent('1');
    expect(stat('waiting')).toHaveTextContent('1');
    expect(document.querySelector('.strip-board b')).toHaveTextContent('–');
    expect(within(r1).queryByRole('button', { name: 'Complete' })).not.toBeInTheDocument();
    expect(within(r2).getByRole('button', { name: 'Call in' })).toBeEnabled();
  });

  test('cancel a waiting appointment', async () => {
    const u = userEvent.setup();
    const { doc } = await arrange();
    renderApp('/doctor', { token: doc.token });
    const r2 = await rowOf('Second Patient');
    await u.click(within(r2).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(within(r2).getByText('Cancelled')).toBeInTheDocument());
    expect(stat('waiting')).toHaveTextContent('1');
  });

  test('remove deletes the appointment after confirmation', async () => {
    const u = userEvent.setup();
    const { doc } = await arrange();
    renderApp('/doctor', { token: doc.token });
    const r1 = await rowOf('First Patient');
    await u.click(within(r1).getByRole('button', { name: 'Remove' }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/Remove token 1 \(First Patient\)/));
    await screen.findByText('Appointment removed');
    await waitFor(() => expect(screen.queryByText('First Patient')).not.toBeInTheDocument());
    expect(screen.getByText('Second Patient')).toBeInTheDocument();
  });

  test('declining the remove confirmation keeps the appointment', async () => {
    const u = userEvent.setup();
    const { doc } = await arrange();
    window.confirm.mockReturnValue(false);
    renderApp('/doctor', { token: doc.token });
    const r1 = await rowOf('First Patient');
    await u.click(within(r1).getByRole('button', { name: 'Remove' }));
    expect(screen.getByText('First Patient')).toBeInTheDocument();
  });

  test('switching the date shows that days queue', async () => {
    const { doc, p1 } = await arrange();
    await book(p1, doc, dayStr(2), 'Future visit');
    renderApp('/doctor', { token: doc.token });
    await screen.findByText('First Patient');
    const date = screen.getByLabelText('Date');
    // fireEvent-style change on a date input
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(date, { target: { value: dayStr(2) } });
    expect(await screen.findByText('Future visit')).toBeInTheDocument();
    expect(screen.queryByText('Fever')).not.toBeInTheDocument();
  });

  test('a patient cancelling elsewhere shows up on the next refresh (polling)', async () => {
    const { doc, p1, a1 } = await arrange();
    renderApp('/doctor', { token: doc.token });
    const r1 = await rowOf('First Patient');
    expect(within(r1).getByText('Waiting')).toBeInTheDocument();
    await http('PATCH', `/appointments/${a1.id}/status`, { token: p1.token, body: { status: 'cancelled' } });
    await waitFor(() => expect(within(r1).getByText('Cancelled')).toBeInTheDocument(), { timeout: 12000 });
  }, 20000);
});

describe('doctor permissions in the UI', () => {
  test('patients tab is read-only: no add, edit or delete controls', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    await makeUser('patient', { name: 'Listed Person' });
    renderApp('/doctor', { token: doc.token });
    await u.click(await screen.findByRole('tab', { name: 'Patients' }));
    await u.type(screen.getByPlaceholderText(/Search by name/), 'Listed Person');
    await u.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Listed Person')).toBeInTheDocument();
    expect(screen.getByText(/View only/)).toBeInTheDocument();
    for (const name of [/add/i, /edit/i, /delete/i, /deactivate/i]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  test('patient search filters the list', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    await makeUser('patient', { name: 'Zebulon Quixote' });
    await makeUser('patient', { name: 'Someone Else Entirely' });
    renderApp('/doctor', { token: doc.token });
    await u.click(await screen.findByRole('tab', { name: 'Patients' }));
    await u.type(screen.getByPlaceholderText(/Search by name/), 'Zebulon');
    await u.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('Zebulon Quixote')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Someone Else Entirely')).not.toBeInTheDocument());
  });

  test('search with no match shows the empty state', async () => {
    const u = userEvent.setup();
    const doc = await makeUser('doctor');
    renderApp('/doctor', { token: doc.token });
    await u.click(await screen.findByRole('tab', { name: 'Patients' }));
    await u.type(screen.getByPlaceholderText(/Search by name/), 'qqqqqnomatch');
    await u.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('No patients found')).toBeInTheDocument();
  });
});
