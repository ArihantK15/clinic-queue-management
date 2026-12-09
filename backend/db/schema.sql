-- Clinic Queue Management schema (PostgreSQL / Supabase compatible, idempotent)

CREATE TABLE IF NOT EXISTS users (
  id             SERIAL PRIMARY KEY,
  name           VARCHAR(100) NOT NULL,
  email          VARCHAR(255) NOT NULL UNIQUE,
  password_hash  TEXT NOT NULL,
  role           VARCHAR(10) NOT NULL CHECK (role IN ('patient', 'doctor', 'admin')),
  phone          VARCHAR(20),
  specialization VARCHAR(100),
  dob            DATE,
  gender         VARCHAR(10) CHECK (gender IN ('male', 'female', 'other')),
  is_active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_role ON users (role);

CREATE TABLE IF NOT EXISTS appointments (
  id               SERIAL PRIMARY KEY,
  patient_id       INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  doctor_id        INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  appointment_date DATE NOT NULL,
  queue_number     INTEGER NOT NULL CHECK (queue_number > 0),
  status           VARCHAR(12) NOT NULL DEFAULT 'booked'
                   CHECK (status IN ('booked', 'in_progress', 'completed', 'cancelled')),
  reason           TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- one token number per doctor per day
CREATE UNIQUE INDEX IF NOT EXISTS uq_appointments_queue
  ON appointments (doctor_id, appointment_date, queue_number);

-- a patient cannot hold two active bookings with the same doctor on the same day
CREATE UNIQUE INDEX IF NOT EXISTS uq_appointments_active_patient_doctor_day
  ON appointments (patient_id, doctor_id, appointment_date)
  WHERE status IN ('booked', 'in_progress');

-- a doctor serves one patient at a time per day
CREATE UNIQUE INDEX IF NOT EXISTS uq_appointments_one_in_progress
  ON appointments (doctor_id, appointment_date)
  WHERE status = 'in_progress';

CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments (patient_id);
CREATE INDEX IF NOT EXISTS idx_appointments_doctor_date ON appointments (doctor_id, appointment_date);

-- Supabase: block direct access through the public PostgREST API.
-- The Express backend connects with the postgres role, which bypasses RLS.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
