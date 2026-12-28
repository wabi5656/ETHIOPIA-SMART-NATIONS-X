-- Ethiopia Smart Nation X (ESN-X) Phase 1 Relational Migration (PostgreSQL 16+)
-- Connects National Public Services, Smart Agriculture, Employment & Skills,
-- AI Human Oversight, and UEMS X Education Interoperability.

CREATE TABLE IF NOT EXISTS esnx_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  sector VARCHAR(40) NOT NULL CHECK (
    sector IN (
      'government','agriculture','healthcare','education','employment',
      'industry','transportation','energy','environment','disaster',
      'finance','innovation','statistics','ai','transparency'
    )
  ),
  ministry_or_agency VARCHAR(180) NOT NULL,
  summary TEXT NOT NULL,
  eligibility TEXT NOT NULL,
  processing_time VARCHAR(80) NOT NULL,
  fee_etb NUMERIC(10,2) NOT NULL DEFAULT 0,
  online_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_essential_public_service BOOLEAN NOT NULL DEFAULT FALSE,
  status VARCHAR(32) NOT NULL DEFAULT 'pilot_demo' CHECK (
    status IN ('pilot_demo','live_uems_bridge','planned_phase_2')
  ),
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_service_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_code VARCHAR(48) UNIQUE NOT NULL,
  service_id UUID NOT NULL REFERENCES esnx_services(id) ON DELETE CASCADE,
  sector VARCHAR(40) NOT NULL,
  applicant_name VARCHAR(180) NOT NULL,
  applicant_region VARCHAR(100) NOT NULL,
  temporary_service_id VARCHAR(64) NOT NULL,
  summary TEXT NOT NULL,
  -- Essential public services prohibit automated denial; officer may only approve or request clarification.
  status VARCHAR(32) NOT NULL DEFAULT 'submitted' CHECK (
    status IN ('submitted','in_review','approved','clarification_requested')
  ),
  reviewed_by VARCHAR(160),
  review_note TEXT,
  human_oversight_confirmed BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_agri_market_prices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  commodity VARCHAR(120) NOT NULL,
  category VARCHAR(48) NOT NULL,
  market_name VARCHAR(140) NOT NULL,
  region VARCHAR(100) NOT NULL,
  unit VARCHAR(40) NOT NULL DEFAULT '100 kg (Quintal)',
  price_etb NUMERIC(12,2) NOT NULL CHECK (price_etb > 0),
  trend VARCHAR(16) NOT NULL DEFAULT 'stable' CHECK (trend IN ('up','stable','down')),
  change_pct NUMERIC(5,2) NOT NULL DEFAULT 0,
  updated_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_agri_advisories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200) NOT NULL,
  region VARCHAR(100) NOT NULL,
  crop_focus VARCHAR(120) NOT NULL,
  severity VARCHAR(20) NOT NULL DEFAULT 'advisory' CHECK (severity IN ('advisory','watch','urgent')),
  summary TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  issued_by VARCHAR(160) NOT NULL,
  issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA'
);

CREATE TABLE IF NOT EXISTS esnx_employment_opportunities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code VARCHAR(40) UNIQUE NOT NULL,
  title VARCHAR(200) NOT NULL,
  organization VARCHAR(180) NOT NULL,
  category VARCHAR(60) NOT NULL,
  opportunity_type VARCHAR(24) NOT NULL CHECK (opportunity_type IN ('job','training','apprenticeship')),
  region VARCHAR(100) NOT NULL,
  salary_or_stipend_etb NUMERIC(12,2),
  deadline DATE NOT NULL,
  slots INTEGER NOT NULL DEFAULT 1,
  status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  source_label VARCHAR(32) NOT NULL DEFAULT 'DEMO DATA',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS esnx_employment_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id UUID NOT NULL REFERENCES esnx_employment_opportunities(id) ON DELETE CASCADE,
  applicant_name VARCHAR(180) NOT NULL,
  region VARCHAR(100) NOT NULL,
  contact_info VARCHAR(160) NOT NULL,
  skill_summary TEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'submitted' CHECK (
    status IN ('submitted','shortlisted','accepted','clarification_requested')
  ),
  reviewed_by VARCHAR(160),
  review_note TEXT,
  submitted_at DATE NOT NULL DEFAULT CURRENT_DATE
);

CREATE TABLE IF NOT EXISTS esnx_ai_oversight_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES users(id),
  domain VARCHAR(40) NOT NULL,
  task_type VARCHAR(60) NOT NULL,
  language VARCHAR(8) NOT NULL,
  subject VARCHAR(160) NOT NULL,
  prompt TEXT NOT NULL,
  response TEXT NOT NULL,
  uncertainty_note TEXT,
  human_review_required BOOLEAN NOT NULL DEFAULT TRUE,
  reviewed_by VARCHAR(160),
  reviewed_at DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_esnx_services_sector ON esnx_services(sector);
CREATE INDEX IF NOT EXISTS idx_esnx_req_status ON esnx_service_requests(status);
CREATE INDEX IF NOT EXISTS idx_esnx_agri_region ON esnx_agri_market_prices(region);
CREATE INDEX IF NOT EXISTS idx_esnx_emp_cat ON esnx_employment_opportunities(category, status);
