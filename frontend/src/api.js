const BASE = import.meta.env.VITE_API_URL || '/api';

/** Thin fetch wrapper: JSON in/out, throws Error(message) with .status and .errors on failure. */
export async function api(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Cannot reach the server. Check that the API is running.'), { status: 0 });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error(data.message || `Request failed (${res.status})`), { status: res.status, errors: data.errors });
  }
  return data;
}

/** Turns an API error into one readable sentence (joins field-level validation messages). */
export const errMsg = (e) =>
  e?.errors?.length ? e.errors.map((x) => (x.field ? `${x.field}: ${x.message}` : x.message)).join('. ') : e?.message || 'Something went wrong';

export const today = () => new Date().toLocaleDateString('en-CA');
export const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toLocaleDateString('en-CA');
};
export const fmtDate = (s) =>
  new Date(`${s}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
