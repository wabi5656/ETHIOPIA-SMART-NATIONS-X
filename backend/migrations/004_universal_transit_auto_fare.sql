-- ETHIO SMART TRANSIT X (v6.0) & ETHIO UNIVERSAL MOBILITY & AUTO FARE X (v7.0)
-- Versioned PostgreSQL 14+ Schema Migration
-- Compatible with low-data public transit operations across Addis Ababa (Finfinnee),
-- regional Ethiopian cities, and future multi-country expansion.

CREATE TABLE IF NOT EXISTS transport_cities (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  local_name TEXT,
  region_or_state TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT 'ET',
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  timezone TEXT NOT NULL DEFAULT 'Africa/Addis_Ababa',
  status TEXT NOT NULL CHECK (status IN ('pilot_reference', 'active', 'expansion_planned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_modes (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  local_name_om TEXT,
  category_group TEXT NOT NULL,
  supports_distance_fare BOOLEAN NOT NULL DEFAULT TRUE,
  supports_fixed_fare BOOLEAN NOT NULL DEFAULT TRUE,
  supports_live_gps BOOLEAN NOT NULL DEFAULT FALSE,
  supports_tickets BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS transport_providers (
  id TEXT PRIMARY KEY,
  city_id TEXT REFERENCES transport_cities(id),
  name TEXT NOT NULL,
  provider_type TEXT NOT NULL CHECK (provider_type IN ('public_authority', 'cooperative', 'private_company', 'digital_platform', 'community')),
  official_verified BOOLEAN NOT NULL DEFAULT FALSE,
  contact_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_operators (
  id TEXT PRIMARY KEY,
  provider_id TEXT REFERENCES transport_providers(id),
  city_id TEXT REFERENCES transport_cities(id),
  name TEXT NOT NULL,
  license_ref TEXT,
  phone_ref TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'pending_review')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_vehicles (
  id TEXT PRIMARY KEY,
  vehicle_code TEXT UNIQUE NOT NULL,
  plate_number TEXT,
  city_id TEXT REFERENCES transport_cities(id),
  mode_code TEXT REFERENCES transport_modes(code),
  operator_id TEXT REFERENCES transport_operators(id),
  capacity INTEGER,
  accessible BOOLEAN NOT NULL DEFAULT FALSE,
  gps_device_status TEXT NOT NULL DEFAULT 'LOCATION UNAVAILABLE',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_drivers (
  id TEXT PRIMARY KEY,
  user_account_id TEXT,
  full_name TEXT NOT NULL,
  license_ref TEXT,
  operator_id TEXT REFERENCES transport_operators(id),
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'verified', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS driver_shifts (
  id TEXT PRIMARY KEY,
  driver_id TEXT REFERENCES transport_drivers(id),
  vehicle_id TEXT REFERENCES transport_vehicles(id),
  route_id TEXT,
  gps_consent_granted BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL CHECK (status IN ('active', 'ended')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS transport_stops (
  id TEXT PRIMARY KEY,
  city_id TEXT REFERENCES transport_cities(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  local_name_om TEXT,
  zone_code TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  data_source TEXT NOT NULL DEFAULT 'manual_config_not_official_api',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (city_id, code)
);

CREATE TABLE IF NOT EXISTS transport_routes (
  id TEXT PRIMARY KEY,
  city_id TEXT REFERENCES transport_cities(id),
  route_code TEXT NOT NULL,
  name TEXT NOT NULL,
  mode_code TEXT REFERENCES transport_modes(code),
  operator_id TEXT REFERENCES transport_operators(id),
  origin_stop_id TEXT REFERENCES transport_stops(id),
  destination_stop_id TEXT REFERENCES transport_stops(id),
  total_distance_km NUMERIC(8,2) NOT NULL DEFAULT 0,
  estimated_duration_min INTEGER,
  data_source TEXT NOT NULL DEFAULT 'manual_config_not_official_api',
  official_verified BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_route_segments (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES transport_routes(id) ON DELETE CASCADE,
  sequence_order INTEGER NOT NULL,
  from_stop_id TEXT NOT NULL REFERENCES transport_stops(id),
  to_stop_id TEXT NOT NULL REFERENCES transport_stops(id),
  distance_km NUMERIC(8,2) NOT NULL,
  avg_duration_min INTEGER NOT NULL DEFAULT 5,
  UNIQUE (route_id, sequence_order)
);

CREATE TABLE IF NOT EXISTS vehicle_locations (
  id TEXT PRIMARY KEY,
  vehicle_id TEXT NOT NULL REFERENCES transport_vehicles(id),
  shift_id TEXT NOT NULL REFERENCES driver_shifts(id),
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  accuracy_m NUMERIC(6,2),
  speed_kmh NUMERIC(5,2),
  heading_deg NUMERIC(5,2),
  freshness_status TEXT NOT NULL CHECK (freshness_status IN (
    'LIVE', 'RECENT UPDATE', 'DELAYED', 'GPS SIGNAL WEAK', 'GPS SIGNAL LOST', 'LAST LOCATION RECEIVED', 'LOCATION UNAVAILABLE'
  )),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS arrival_predictions (
  id TEXT PRIMARY KEY,
  route_id TEXT NOT NULL REFERENCES transport_routes(id),
  stop_id TEXT NOT NULL REFERENCES transport_stops(id),
  vehicle_id TEXT REFERENCES transport_vehicles(id),
  eta_minutes INTEGER,
  confidence TEXT NOT NULL CHECK (confidence IN ('live_gps', 'last_known', 'schedule_estimate', 'unavailable')),
  calculated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fare_tariffs (
  id TEXT PRIMARY KEY,
  city_id TEXT REFERENCES transport_cities(id),
  mode_code TEXT REFERENCES transport_modes(code),
  tariff_name TEXT NOT NULL,
  authority_source TEXT NOT NULL,
  official_verified BOOLEAN NOT NULL DEFAULT FALSE,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  effective_from DATE NOT NULL,
  effective_to DATE,
  version_num INTEGER NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fare_rules (
  id TEXT PRIMARY KEY,
  tariff_id TEXT NOT NULL REFERENCES fare_tariffs(id) ON DELETE CASCADE,
  pricing_model TEXT NOT NULL CHECK (pricing_model IN (
    'distance_based', 'fixed_route', 'zone_based', 'stage_based', 'time_based',
    'meter_based', 'provider_defined', 'pass_subscription', 'multi_leg'
  )),
  route_id TEXT REFERENCES transport_routes(id),
  zone_code TEXT,
  base_fare NUMERIC(10,2) NOT NULL DEFAULT 0,
  rate_per_km NUMERIC(10,2) NOT NULL DEFAULT 0,
  rate_per_minute NUMERIC(10,2) NOT NULL DEFAULT 0,
  min_fare NUMERIC(10,2) NOT NULL DEFAULT 0,
  max_fare NUMERIC(10,2),
  peak_multiplier NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  transfer_discount_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS journey_sessions (
  id TEXT PRIMARY KEY,
  trip_ref TEXT UNIQUE NOT NULL,
  user_account_id TEXT NOT NULL,
  city_id TEXT REFERENCES transport_cities(id),
  mode_code TEXT REFERENCES transport_modes(code),
  route_id TEXT REFERENCES transport_routes(id),
  vehicle_id TEXT REFERENCES transport_vehicles(id),
  boarding_stop_name TEXT NOT NULL,
  destination_stop_name TEXT NOT NULL,
  distance_km NUMERIC(8,2) NOT NULL DEFAULT 0,
  duration_min INTEGER,
  pricing_model TEXT NOT NULL,
  expected_fare_amount NUMERIC(10,2) NOT NULL DEFAULT 0,
  final_fare_amount NUMERIC(10,2),
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  tariff_id TEXT REFERENCES fare_tariffs(id),
  official_tariff_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL CHECK (status IN ('active', 'destination_approaching', 'completed', 'cancelled')),
  checkin_method TEXT NOT NULL CHECK (checkin_method IN ('manual', 'qr', 'gps_assisted')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  ended_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS boarding_events (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES journey_sessions(id) ON DELETE CASCADE,
  stop_name TEXT NOT NULL,
  method TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS destination_events (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES journey_sessions(id) ON DELETE CASCADE,
  stop_name TEXT NOT NULL,
  alert_triggered BOOLEAN NOT NULL DEFAULT FALSE,
  confirmed_by_user BOOLEAN NOT NULL DEFAULT FALSE,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bus_tickets (
  id TEXT PRIMARY KEY,
  ticket_code TEXT UNIQUE NOT NULL,
  journey_id TEXT NOT NULL REFERENCES journey_sessions(id),
  user_account_id TEXT NOT NULL,
  route_summary TEXT NOT NULL,
  fare_amount NUMERIC(10,2) NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  qr_verification_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('issued_unpaid', 'payment_pending_provider', 'paid_cash_recorded', 'paid_provider_verified', 'void')),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payment_transactions (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES journey_sessions(id),
  ticket_id TEXT REFERENCES bus_tickets(id),
  user_account_id TEXT NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,
  provider_name TEXT NOT NULL,
  amount NUMERIC(10,2) NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  provider_ref TEXT,
  status TEXT NOT NULL CHECK (status IN ('pending_provider_confirmation', 'recorded_cash', 'verified_paid', 'failed', 'refunded')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS digital_receipts (
  id TEXT PRIMARY KEY,
  receipt_code TEXT UNIQUE NOT NULL,
  journey_id TEXT NOT NULL REFERENCES journey_sessions(id),
  ticket_id TEXT REFERENCES bus_tickets(id),
  payment_id TEXT REFERENCES payment_transactions(id),
  breakdown_json JSONB NOT NULL,
  verification_sha256 TEXT NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS journey_transfers (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES journey_sessions(id) ON DELETE CASCADE,
  leg_order INTEGER NOT NULL,
  from_stop_name TEXT NOT NULL,
  to_stop_name TEXT NOT NULL,
  mode_code TEXT,
  distance_km NUMERIC(8,2) NOT NULL DEFAULT 0,
  leg_fare_amount NUMERIC(10,2) NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transport_complaints (
  id TEXT PRIMARY KEY,
  complaint_ref TEXT UNIQUE NOT NULL,
  reporter_account_id TEXT,
  reporter_name TEXT NOT NULL,
  journey_id TEXT REFERENCES journey_sessions(id),
  city_id TEXT REFERENCES transport_cities(id),
  route_label TEXT NOT NULL,
  vehicle_plate_or_id TEXT,
  complaint_type TEXT NOT NULL CHECK (complaint_type IN (
    'fare_overcharging', 'unsafe_driving', 'refused_boarding', 'route_deviation', 'no_receipt', 'accessibility', 'other'
  )),
  expected_fare NUMERIC(10,2),
  requested_fare NUMERIC(10,2),
  paid_fare NUMERIC(10,2),
  currency_code TEXT NOT NULL DEFAULT 'ETB',
  overcharge_difference NUMERIC(10,2),
  description TEXT NOT NULL,
  operator_response TEXT,
  appeal_note TEXT,
  status TEXT NOT NULL CHECK (status IN (
    'RECEIVED', 'UNDER REVIEW', 'OPERATOR RESPONSE REQUIRED', 'VERIFIED', 'NOT SUBSTANTIATED', 'RESOLVED', 'CLOSED'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS complaint_evidence (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL REFERENCES transport_complaints(id) ON DELETE CASCADE,
  evidence_type TEXT NOT NULL,
  reference_note TEXT NOT NULL,
  sha256_hash TEXT NOT NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS transport_audit_logs (
  id TEXT PRIMARY KEY,
  actor_account_id TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_transit_routes_city ON transport_routes(city_id);
CREATE INDEX IF NOT EXISTS idx_transit_stops_city ON transport_stops(city_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_loc_vehicle ON vehicle_locations(vehicle_id, recorded_at DESC);
CREATE INDEX IF NOT EXISTS idx_journeys_user ON journey_sessions(user_account_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON transport_complaints(status, created_at DESC);
