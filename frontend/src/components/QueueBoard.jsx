import { useEffect, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { fmtDate } from '../api.js';

/**
 * Waiting-room display for one appointment: the patient's own token next to "now serving".
 * Refreshes every 8 seconds so the patient can watch the queue move.
 */
export default function QueueBoard({ appt }) {
  const { call } = useAuth();
  const [q, setQ] = useState(null);

  useEffect(() => {
    let on = true;
    const run = () =>
      call(`/appointments/queue?doctor_id=${appt.doctor_id}&date=${appt.appointment_date}`)
        .then((r) => on && setQ(r.data))
        .catch(() => {});
    run();
    const t = setInterval(run, 8000);
    return () => {
      on = false;
      clearInterval(t);
    };
  }, [call, appt.doctor_id, appt.appointment_date, appt.status]);

  const ahead = q ? q.entries.filter((e) => e.queue_number < appt.queue_number && ['booked', 'in_progress'].includes(e.status)).length : null;
  const mine = appt.status === 'in_progress';

  let message = 'Loading the queue…';
  if (q) {
    if (mine) message = 'The doctor is ready for you.';
    else if (ahead === 0) message = q.now_serving ? 'You are next.' : 'You are first in line. Waiting for the doctor to start.';
    else message = `${ahead} ${ahead === 1 ? 'patient' : 'patients'} ahead of you.`;
  }

  return (
    <section className="board" aria-label="Your place in the queue">
      <div className="board-main">
        <div className="board-cell">
          <span className="board-label">Your token</span>
          <span className="board-num">{appt.queue_number}</span>
        </div>
        <div className="board-cell serving">
          <span className="board-label">Now serving</span>
          <span className="board-num amber">{q?.now_serving ?? '–'}</span>
        </div>
      </div>
      <div className="board-foot">
        <strong>{message}</strong>
        <span>{appt.doctor_name} · {fmtDate(appt.appointment_date)}</span>
      </div>
    </section>
  );
}
