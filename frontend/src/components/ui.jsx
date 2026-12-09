import { createContext, useCallback, useContext, useEffect, useState } from 'react';

// ---------- toasts
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const toast = useCallback((message, type = 'ok') => {
    const id = Math.random();
    setItems((s) => [...s, { id, message, type }]);
    setTimeout(() => setItems((s) => s.filter((i) => i.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((i) => (
          <div key={i.id} className={`toast ${i.type}`}>{i.message}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

// ---------- modal
export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <h3>{title}</h3>
          <button className="icon" onClick={onClose} aria-label="Close">×</button>
        </header>
        {children}
      </div>
    </div>
  );
}

// ---------- small pieces
const STATUS_LABEL = { booked: 'Waiting', in_progress: 'With doctor', completed: 'Done', cancelled: 'Cancelled' };
export const Badge = ({ status }) => <span className={`badge ${status}`}>{STATUS_LABEL[status] || status}</span>;

/** Ticket-shaped token number: the queue position the patient is holding */
export const Token = ({ n }) => <span className="token">{n}</span>;

export const Empty = ({ title, hint }) => (
  <div className="empty">
    <strong>{title}</strong>
    {hint && <p>{hint}</p>}
  </div>
);

export function Pager({ meta, page, setPage }) {
  if (!meta || meta.pages <= 1) return null;
  return (
    <div className="pager">
      <button className="btn ghost sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
      <span>Page {page} of {meta.pages}</span>
      <button className="btn ghost sm" disabled={page >= meta.pages} onClick={() => setPage(page + 1)}>Next</button>
    </div>
  );
}

export const Field = ({ label, hint, children }) => (
  <label className="field">
    <span>{label}</span>
    {children}
    {hint && <small>{hint}</small>}
  </label>
);
