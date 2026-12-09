# Clinic Queue Management: Backend API

Node.js + Express + PostgreSQL (Supabase). Roles: **patient**, **doctor**, **admin**.

## Run

```bash
npm install
cp .env.example .env   # optional: only needed to change settings or use Supabase
npm run seed           # demo data (admin, 2 doctors, 2 patients, 3 appointments)
npm start              # http://localhost:4000
```

- With `DATABASE_URL` empty it uses an embedded Postgres (PGlite) so it runs anywhere.
- With `DATABASE_URL` set (Supabase) it uses the cloud database. See "Supabase" below.
- Default admin (auto-created): `admin@clinic.com` / `Admin@123`. Demo users from the seed: password `Password1`.

```bash
npm test                                          # 46 automated tests
npm run postman                                   # regenerate both Postman collections
node postman/run-local.js http://localhost:4000   # replay the JSON collection from the terminal
node postman/run-local.js http://localhost:4000 Clinic-Queue-Quick-URLs.postman_collection.json
```

Port 4000 is used because macOS reserves 5000 for AirPlay. Change with `PORT`.

## Endpoints (`/api`, JSON)

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| POST | /api/auth/register | Register (patient or doctor) | Public |
| POST | /api/auth/login | Login, receive token | Public |
| GET | /api/auth/me | My profile | Logged in |
| PUT | /api/auth/me | Update my profile | Logged in |
| PUT | /api/auth/me/password | Change my password | Logged in |
| GET | /api/doctors | List doctors (active only for non-admins) | Logged in |
| GET | /api/doctors/:id | One doctor | Logged in |
| POST | /api/doctors | Create doctor | Admin |
| PUT | /api/doctors/:id | Update doctor | Admin |
| DELETE | /api/doctors/:id | Delete doctor | Admin |
| GET | /api/patients | List patients | Doctor (read only), Admin |
| GET | /api/patients/:id | One patient | Doctor (read only), Admin |
| POST | /api/patients | Create patient | Admin |
| PUT | /api/patients/:id | Update patient | Admin |
| DELETE | /api/patients/:id | Delete patient | Admin |
| POST | /api/appointments | Book an appointment (gets a queue number) | Patient (self), Admin (for a patient) |
| GET | /api/appointments | List appointments (own for patient/doctor, all for admin) | Logged in |
| GET | /api/appointments/:id | One appointment | Owner patient, its doctor, Admin |
| GET | /api/appointments/queue?doctor_id=&date= | Live queue for a doctor | Logged in |
| PUT | /api/appointments/:id | Edit / reschedule | Owner patient (while booked), Admin |
| PATCH | /api/appointments/:id/status | in_progress / completed / cancelled | Doctor (own), Admin; patient may only cancel own |
| DELETE | /api/appointments/:id | Remove an appointment | Doctor (own), Admin |
| GET | /api/admin/stats | Dashboard counts | Admin |
| GET/POST/PUT/DELETE | /api/users[/:id] | Manage every account | Admin |

## Quick URLs (no JSON needed)

For demos: every field is a query parameter and the token can be `?token=`. Same rules as `/api`.
Visit `GET /` for the list. Examples (all `METHOD url`, nothing in the body):

```
POST   /register?name=Rahul&email=rahul@mail.com&password=Password1
POST   /login?email=admin@clinic.com&password=Admin@123
POST   /doctor/create?token=<jwt>&name=Dr Asha&email=asha@clinic.com&password=Password1&specialization=ENT
GET    /doctor/list?token=<jwt>
PUT    /doctor/update/3?token=<jwt>&specialization=Cardiology
DELETE /doctor/delete/3?token=<jwt>
POST   /appointment/book?token=<jwt>&doctor_id=2&appointment_date=2026-12-12&reason=Fever
GET    /appointment/list?token=<jwt>
PUT    /appointment/start/1?token=<jwt>      (also /complete/:id and /cancel/:id)
DELETE /appointment/delete/1?token=<jwt>
```

Resources: `/user`, `/doctor`, `/patient` each have `/list`, `/get/:id`, `/create`, `/update/:id`, `/delete/:id`.
Appointments: `/appointment/book|list|get/:id|queue|update/:id|status/:id|cancel/:id|start/:id|complete/:id|delete/:id`. Also `/admin/stats`, `/me`.
`x-www-form-urlencoded` and form-data bodies also work. This mode is on outside production (`LENIENT_INPUT=true` forces it on;
credentials in URLs are fine for a demo but not for real use). Passwords and tokens are masked in server logs.

## Postman
- `postman/Clinic-Queue-API.postman_collection.json`: JSON bodies, bearer auth (54 requests).
- `postman/Clinic-Queue-Quick-URLs.postman_collection.json`: URL-only (46 requests).

Import, then run folders in order (or use the Runner). Tokens and ids are saved into variables automatically.
Each request name shows its expected status, and folders 3, 5 and 7 prove the refusals (403 / 401 / 400).

## Architecture
`routes -> validate (zod) -> authenticate (JWT) -> authorize (role) -> controller -> service -> db`.
One central error handler returns `{ success:false, message, errors? }`.

Rules enforced: queue numbers are per doctor per day and never reused; a patient cannot hold two active bookings with the
same doctor on a day; a doctor serves one patient at a time; dates cannot be in the past (clinic timezone `CLINIC_TZ`, default
Asia/Kolkata) or beyond 90 days; deactivated users lose access immediately; patients see only their own name in the queue.

## Supabase
Project `clinic-queue-management` (ref `dtmelqtltctikvftfbth`, ap-south-1) already has the schema applied (migration
`clinic_queue_initial_schema`, RLS on). To point the backend at it:
1. Dashboard -> **Connect** -> *Transaction pooler* string (port 6543); put it in `.env` as `DATABASE_URL` with your DB password.
2. `npm run seed && npm start`. The schema re-applies idempotently on boot.

Deploy (Render / Railway / Vercel): set `DATABASE_URL`, `JWT_SECRET` (long random), `NODE_ENV=production`, `CORS_ORIGIN`
(frontend URL), `ADMIN_EMAIL`, `ADMIN_PASSWORD`, optionally `LENIENT_INPUT=true` if Sir will test with URL-only requests.
