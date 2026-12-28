-- UEMS X — Universal Education Management Super Ecosystem
-- Migration 014: Digital Library, Smart Education Marketplace, Research & Innovation Center,
-- Career Connect, Smart School Transport, Open Innovation Platform & GPS Attendance Check-Ins.
-- Additive migration: preserves all existing tables and data.

CREATE TABLE IF NOT EXISTS library_items (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  isbn_or_code      TEXT NOT NULL,
  title             TEXT NOT NULL,
  author            TEXT NOT NULL,
  category          TEXT NOT NULL,
  language          TEXT NOT NULL DEFAULT 'om',
  media_format      TEXT NOT NULL CHECK (media_format IN ('book', 'ebook', 'journal', 'video', 'audio')),
  total_copies      INT NOT NULL DEFAULT 1 CHECK (total_copies >= 0),
  available_copies  INT NOT NULL DEFAULT 1 CHECK (available_copies >= 0),
  resource_url      TEXT,
  added_by          TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_library_items_school ON library_items(school_id, category);

CREATE TABLE IF NOT EXISTS library_loans (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  item_id           TEXT NOT NULL REFERENCES library_items(id) ON DELETE CASCADE,
  borrower_user_id  TEXT NOT NULL,
  borrower_name     TEXT NOT NULL,
  borrower_role     TEXT NOT NULL,
  borrowed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_date          DATE NOT NULL,
  returned_at       TIMESTAMPTZ,
  status            TEXT NOT NULL CHECK (status IN ('borrowed', 'returned', 'overdue')) DEFAULT 'borrowed'
);
CREATE INDEX IF NOT EXISTS idx_library_loans_item ON library_loans(item_id, status);

CREATE TABLE IF NOT EXISTS marketplace_listings (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL,
  seller_user_id    TEXT NOT NULL,
  seller_name       TEXT NOT NULL,
  title             TEXT NOT NULL,
  category          TEXT NOT NULL CHECK (category IN ('textbooks', 'devices', 'uniforms', 'courses', 'lab_kits', 'software')),
  description       TEXT NOT NULL,
  price_etb         NUMERIC(12, 2) NOT NULL CHECK (price_etb >= 0),
  stock_qty         INT NOT NULL DEFAULT 1 CHECK (stock_qty >= 0),
  status            TEXT NOT NULL CHECK (status IN ('pending_approval', 'approved', 'rejected', 'sold_out')) DEFAULT 'pending_approval',
  approved_by       TEXT,
  approved_at       TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_marketplace_status ON marketplace_listings(status, category);

CREATE TABLE IF NOT EXISTS marketplace_orders (
  id                TEXT PRIMARY KEY,
  listing_id        TEXT NOT NULL REFERENCES marketplace_listings(id) ON DELETE CASCADE,
  school_id         TEXT NOT NULL,
  buyer_user_id     TEXT NOT NULL,
  buyer_name        TEXT NOT NULL,
  quantity          INT NOT NULL CHECK (quantity > 0),
  total_etb         NUMERIC(12, 2) NOT NULL CHECK (total_etb >= 0),
  status            TEXT NOT NULL CHECK (status IN ('placed', 'confirmed', 'fulfilled', 'cancelled')) DEFAULT 'placed',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_marketplace_orders_buyer ON marketplace_orders(buyer_user_id);

CREATE TABLE IF NOT EXISTS research_projects (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL,
  title             TEXT NOT NULL,
  abstract          TEXT NOT NULL,
  authors           TEXT[] NOT NULL DEFAULT '{}',
  discipline        TEXT NOT NULL,
  academic_year     TEXT NOT NULL,
  citations_count   INT NOT NULL DEFAULT 0,
  status            TEXT NOT NULL CHECK (status IN ('submitted', 'under_review', 'published', 'revision_requested')) DEFAULT 'submitted',
  submitted_by      TEXT NOT NULL,
  reviewed_by       TEXT,
  review_note       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  published_at      TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_research_school_status ON research_projects(school_id, status);

CREATE TABLE IF NOT EXISTS career_opportunities (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL DEFAULT 'national',
  title             TEXT NOT NULL,
  organization      TEXT NOT NULL,
  opportunity_type  TEXT NOT NULL CHECK (opportunity_type IN ('internship', 'apprenticeship', 'job', 'fellowship')),
  region            TEXT NOT NULL,
  stipend_etb       NUMERIC(12, 2),
  deadline          DATE NOT NULL,
  requirements      TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('open', 'closed')) DEFAULT 'open',
  posted_by         TEXT NOT NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS career_applications (
  id                TEXT PRIMARY KEY,
  opportunity_id    TEXT NOT NULL REFERENCES career_opportunities(id) ON DELETE CASCADE,
  applicant_user_id TEXT NOT NULL,
  applicant_name    TEXT NOT NULL,
  applicant_role    TEXT NOT NULL,
  education_summary TEXT NOT NULL,
  motivation        TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('submitted', 'shortlisted', 'accepted', 'declined')) DEFAULT 'submitted',
  submitted_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (opportunity_id, applicant_user_id)
);

CREATE TABLE IF NOT EXISTS transport_routes (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_code        TEXT NOT NULL,
  route_name        TEXT NOT NULL,
  driver_name       TEXT NOT NULL,
  driver_phone      TEXT NOT NULL,
  vehicle_plate     TEXT NOT NULL,
  capacity          INT NOT NULL CHECK (capacity > 0),
  morning_departure TEXT NOT NULL,
  evening_return    TEXT NOT NULL,
  stops             TEXT[] NOT NULL DEFAULT '{}',
  status            TEXT NOT NULL CHECK (status IN ('active', 'maintenance', 'suspended')) DEFAULT 'active',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (school_id, route_code)
);

CREATE TABLE IF NOT EXISTS transport_boarding_logs (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  route_id          TEXT NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
  student_id        TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  event_type        TEXT NOT NULL CHECK (event_type IN ('boarded', 'alighted')),
  stop_name         TEXT NOT NULL,
  parent_notified   BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_by       TEXT NOT NULL,
  recorded_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_transport_logs_route ON transport_boarding_logs(route_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS innovation_proposals (
  id                TEXT PRIMARY KEY,
  school_id         TEXT NOT NULL DEFAULT 'national',
  title             TEXT NOT NULL,
  category          TEXT NOT NULL CHECK (category IN ('edtech', 'accessibility', 'sustainability', 'curriculum', 'administration', 'connectivity')),
  problem_statement TEXT NOT NULL,
  proposed_solution TEXT NOT NULL,
  submitted_by_id   TEXT NOT NULL,
  submitted_by_name TEXT NOT NULL,
  status            TEXT NOT NULL CHECK (status IN ('open', 'shortlisted', 'piloting', 'archived')) DEFAULT 'open',
  review_note       TEXT,
  reviewed_by       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS innovation_votes (
  proposal_id       TEXT NOT NULL REFERENCES innovation_proposals(id) ON DELETE CASCADE,
  voter_user_id     TEXT NOT NULL,
  voted_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (proposal_id, voter_user_id)
);

CREATE TABLE IF NOT EXISTS gps_attendance_checkins (
  id                TEXT PRIMARY KEY,
  event_id          TEXT NOT NULL UNIQUE,
  school_id         TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
  student_id        TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  latitude          NUMERIC(9, 6) NOT NULL,
  longitude         NUMERIC(9, 6) NOT NULL,
  distance_meters   NUMERIC(10, 2) NOT NULL,
  campus_radius_m   NUMERIC(10, 2) NOT NULL,
  verified          BOOLEAN NOT NULL DEFAULT FALSE,
  source            TEXT NOT NULL CHECK (source IN ('gps_live', 'offline_queue')) DEFAULT 'gps_live',
  recorded_by       TEXT NOT NULL,
  recorded_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_gps_checkins_school ON gps_attendance_checkins(school_id, recorded_at DESC);
