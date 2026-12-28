-- ETHIOPIA SMART NATIONS X — VERSION 10.0
-- GLOBAL SMART MOBILITY & TRANSPORT INTELLIGENCE ECOSYSTEM
-- PostgreSQL 14+ Versioned Migration (extends 004_universal_transit_auto_fare.sql)

CREATE TABLE IF NOT EXISTS vehicle_maintenance_logs (
  id TEXT PRIMARY KEY,
  vehicle_code TEXT NOT NULL,
  service_type TEXT NOT NULL,
  description TEXT NOT NULL,
  odometer_km NUMERIC(10,1),
  cost_amount NUMERIC(12,2),
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  next_due_date DATE,
  recorded_by_account_id TEXT NOT NULL,
  service_date DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS traffic_events (
  id TEXT PRIMARY KEY,
  city TEXT NOT NULL,
  corridor TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'severe', 'road_closed')),
  delay_estimate_min INTEGER,
  cause_summary TEXT NOT NULL,
  alternative_route_note TEXT,
  source_type TEXT NOT NULL CHECK (source_type IN ('user_report_unverified', 'operator_submitted', 'official_authority_api')),
  location_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cleared')),
  reported_by_account_id TEXT NOT NULL,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  cleared_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS road_incidents (
  id TEXT PRIMARY KEY,
  incident_ref TEXT UNIQUE NOT NULL,
  city TEXT NOT NULL,
  corridor_or_location TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('accident', 'hazard', 'obstruction', 'signal_failure', 'pedestrian_risk', 'flooding', 'other')),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'moderate', 'high', 'critical')),
  description TEXT NOT NULL,
  evidence_note TEXT,
  evidence_sha256 TEXT,
  location_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  assigned_institution TEXT,
  status TEXT NOT NULL DEFAULT 'REPORTED' CHECK (status IN ('REPORTED', 'VERIFIED', 'RESPONDING', 'CLEARED', 'CLOSED')),
  reported_by_account_id TEXT NOT NULL,
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS road_maintenance_reports (
  id TEXT PRIMARY KEY,
  ticket_ref TEXT UNIQUE NOT NULL,
  city TEXT NOT NULL,
  location_label TEXT NOT NULL,
  issue_type TEXT NOT NULL CHECK (issue_type IN ('pothole', 'damaged_road', 'blocked_drainage', 'missing_signage', 'broken_lighting', 'unsafe_crossing', 'other')),
  severity TEXT NOT NULL CHECK (severity IN ('low', 'medium', 'high', 'urgent')),
  description TEXT NOT NULL,
  location_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  assigned_agency TEXT,
  repair_status TEXT NOT NULL DEFAULT 'REPORTED' CHECK (repair_status IN ('REPORTED', 'VERIFIED', 'ASSIGNED', 'IN REPAIR', 'COMPLETED', 'REJECTED')),
  completion_evidence_note TEXT,
  reported_by_account_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parking_facilities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  district TEXT,
  total_spaces INTEGER NOT NULL CHECK (total_spaces >= 0),
  verified_available_spaces INTEGER,
  occupancy_source TEXT NOT NULL DEFAULT 'unavailable_no_sensor' CHECK (occupancy_source IN ('unavailable_no_sensor', 'operator_manual', 'verified_iot_sensor')),
  rate_per_hour NUMERIC(10,2) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  official_tariff_verified BOOLEAN NOT NULL DEFAULT FALSE,
  accessible_spaces INTEGER DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parking_sessions (
  id TEXT PRIMARY KEY,
  session_ref TEXT UNIQUE NOT NULL,
  facility_id TEXT NOT NULL REFERENCES parking_facilities(id),
  user_account_id TEXT NOT NULL,
  vehicle_plate_ref TEXT,
  duration_hours NUMERIC(6,2) NOT NULL,
  total_fee NUMERIC(10,2) NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  payment_status TEXT NOT NULL CHECK (payment_status IN ('cash_recorded', 'pending_provider_confirmation', 'verified_paid')),
  status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'disputed')),
  receipt_sha256 TEXT NOT NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS freight_shipments (
  id TEXT PRIMARY KEY,
  shipment_ref TEXT UNIQUE NOT NULL,
  owner_account_id TEXT NOT NULL,
  cargo_summary TEXT NOT NULL,
  origin_city TEXT NOT NULL,
  destination_city TEXT NOT NULL,
  weight_kg NUMERIC(12,2),
  quoted_charge NUMERIC(12,2) NOT NULL,
  additional_fees NUMERIC(12,2) NOT NULL DEFAULT 0,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  carrier_name TEXT,
  payment_status TEXT NOT NULL DEFAULT 'quote_only_no_online_settlement',
  status TEXT NOT NULL DEFAULT 'REQUESTED' CHECK (status IN ('REQUESTED', 'ASSIGNED', 'IN TRANSIT', 'DELIVERED', 'CANCELLED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS school_mobility_profiles (
  id TEXT PRIMARY KEY,
  masked_student_ref TEXT UNIQUE NOT NULL,
  guardian_account_id TEXT NOT NULL,
  school_name TEXT NOT NULL,
  provider_name TEXT,
  accessibility_needs TEXT,
  parent_notifications_approved BOOLEAN NOT NULL DEFAULT FALSE,
  public_location_disabled BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS institutional_integrations (
  id TEXT PRIMARY KEY,
  institution_type TEXT NOT NULL,
  institution_name TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'ET',
  protocol_label TEXT NOT NULL,
  connection_status TEXT NOT NULL DEFAULT 'awaiting_agreement_and_api' CHECK (connection_status IN ('awaiting_agreement_and_api', 'sandbox_ready', 'authorized_live')),
  notes TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mobility_notifications (
  id TEXT PRIMARY KEY,
  user_account_id TEXT NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_flag BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS mobility_audit_logs (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_traffic_city_status ON traffic_events(city, status, reported_at DESC);
CREATE INDEX IF NOT EXISTS idx_incidents_city_cat ON road_incidents(city, category, reported_at DESC);
CREATE INDEX IF NOT EXISTS idx_maint_city_status ON road_maintenance_reports(city, repair_status);
CREATE INDEX IF NOT EXISTS idx_freight_owner ON freight_shipments(owner_account_id, created_at DESC);
