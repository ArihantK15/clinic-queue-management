# ClinicQ: Clinic Queue Management (React frontend)

React 19 + Vite + React Router. Talks to the Express API in `../backend` (JSON under `/api`).

## Run (development)

Start the backend first (`cd ../backend && npm start`, port 4000), then:

```bash
npm install
npm run dev        # http://localhost:5173
```

In development `/api` is proxied to `http://localhost:4000`, so there are no CORS issues.
To point at a different backend: `VITE_PROXY_TARGET=http://localhost:4200 npm run dev`.

Demo logins (after `npm run seed` in the backend): the login page has Admin / Doctor / Patient buttons that fill them in.

## What each role sees

| Role | Screen |
|---|---|
| Patient | Waiting-room board (own token and "now serving", refreshes every 8s), book a visit, change or cancel own appointments |
| Doctor | Today's queue in token order: call in, complete, cancel, remove. Read-only patient list |
| Admin | Overview stats, all appointments (filter, book for a patient, edit, delete), add/edit/deactivate/delete doctors and patients |

Routes are guarded by role: opening another role's URL redirects to your own dashboard.

## Structure

```
src/
├── main.jsx            Providers: router, toasts, auth
├── App.jsx             Routes + role guard
├── api.js              fetch wrapper, error formatting, date helpers
├── auth.jsx            Auth context: login, register, logout, authenticated calls (401 signs out)
├── styles.css          Design tokens and all styles
├── components/         Shell (top bar), QueueBoard, UserManager, AppointmentManager, ui (toast, modal, badge, token, pager)
└── pages/              Login, Register, PatientDashboard, DoctorDashboard, AdminDashboard
```

## Deploy

```bash
VITE_API_URL=https://<your-backend>/api npm run build    # outputs dist/
```

Host `dist/` on any static host (Vercel, Netlify). Single-page routing needs a rewrite of all paths to `index.html`.
On the backend set `CORS_ORIGIN` to the frontend URL.
