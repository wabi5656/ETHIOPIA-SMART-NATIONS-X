-- UEMS ∞ GLOBAL: Universal Super Administration & System Governance Engine
-- PostgreSQL Migration 012 (Additive, Backward-Compatible with Migrations 001–011)
-- Adds multi-tenant global tables, RBAC/ABAC dynamic permission engine,
-- universal multi-level approval workflows, emergency break-glass auditing,
-- frontend/system inspection error logs, signed release governance, and backup manifests.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Multi-Tenant & Interoperable Global Core
CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_code VARCHAR(40) NOT NULL UNIQUE,
    display_name VARCHAR(200) NOT NULL,
    country_code CHAR(2) NOT NULL DEFAULT 'ET',
    privacy_regime VARCHAR(64) NOT NULL DEFAULT 'National Education Data Protection',
    status VARCHAR(20) NOT NULL DEFAULT 'active'
        CHECK (status IN ('active', 'suspended', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS global_institutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    institution_code VARCHAR(60) NOT NULL,
    name VARCHAR(250) NOT NULL,
    institution_type VARCHAR(40) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, institution_code)
);

CREATE TABLE IF NOT EXISTS global_people (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    person_number VARCHAR(80) NOT NULL,
    given_name VARCHAR(120) NOT NULL,
    family_name VARCHAR(120),
    preferred_language VARCHAR(20) NOT NULL DEFAULT 'om',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, person_number)
);

CREATE TABLE IF NOT EXISTS global_audit_events (
    id BIGSERIAL PRIMARY KEY,
    tenant_id UUID REFERENCES tenants(id),
    actor_person_id UUID REFERENCES global_people(id),
    actor_username VARCHAR(80),
    action VARCHAR(120) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(120),
    event_hash CHAR(64) NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

-- 2. Dynamic RBAC + ABAC Permission Engine
CREATE TABLE IF NOT EXISTS global_custom_roles (
    id TEXT PRIMARY KEY,
    tenant_code VARCHAR(40) NOT NULL DEFAULT 'ET-FED',
    role_code VARCHAR(64) UNIQUE NOT NULL,
    display_name VARCHAR(140) NOT NULL,
    description TEXT NOT NULL,
    base_role VARCHAR(40) NOT NULL,
    allowed_modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    actions_json JSONB NOT NULL DEFAULT '["VIEW"]'::jsonb,
    is_system_role BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deprecated', 'disabled')),
    created_by VARCHAR(140) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dynamic_permission_grants (
    id TEXT PRIMARY KEY,
    subject_username VARCHAR(80) NOT NULL,
    custom_role_code VARCHAR(64),
    module_key VARCHAR(64) NOT NULL,
    actions_json JSONB NOT NULL DEFAULT '["VIEW"]'::jsonb,
    abac_attributes_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    delegated_by VARCHAR(140) NOT NULL,
    temporary_access BOOLEAN NOT NULL DEFAULT FALSE,
    expires_at TIMESTAMPTZ,
    status VARCHAR(24) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked', 'expired')),
    review_note TEXT,
    revoked_by VARCHAR(140),
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS emergency_access_logs (
    id TEXT PRIMARY KEY,
    grantee_username VARCHAR(80) NOT NULL,
    grantee_name VARCHAR(140) NOT NULL,
    scope_modules_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    reason TEXT NOT NULL,
    authorized_by VARCHAR(140) NOT NULL,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    revoked_by VARCHAR(140),
    immutable_digest CHAR(64) NOT NULL
);

-- 3. Universal Configurable Approval Engine
CREATE TABLE IF NOT EXISTS approval_workflows (
    id TEXT PRIMARY KEY,
    workflow_code VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(160) NOT NULL,
    operation_type VARCHAR(80) NOT NULL,
    institution_id VARCHAR(64),
    approval_mode VARCHAR(32) NOT NULL CHECK (approval_mode IN ('single_level', 'multi_level', 'auto_routed')),
    steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    conflict_of_interest_guard BOOLEAN NOT NULL DEFAULT TRUE,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by VARCHAR(140) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_requests (
    id TEXT PRIMARY KEY,
    workflow_id TEXT NOT NULL REFERENCES approval_workflows(id),
    operation_type VARCHAR(80) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(120) NOT NULL,
    title VARCHAR(200) NOT NULL,
    payload_summary TEXT NOT NULL,
    requester_username VARCHAR(80) NOT NULL,
    requester_name VARCHAR(140) NOT NULL,
    institution_id VARCHAR(64),
    current_step_order INT NOT NULL DEFAULT 1,
    status VARCHAR(32) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'in_review', 'approved', 'rejected', 'returned_for_correction')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approval_steps (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
    step_order INT NOT NULL,
    step_label VARCHAR(120) NOT NULL,
    required_role VARCHAR(40) NOT NULL,
    delegated_to_username VARCHAR(80),
    status VARCHAR(32) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'approved', 'rejected', 'returned_for_correction', 'delegated'))
);

CREATE TABLE IF NOT EXISTS approval_decisions (
    id TEXT PRIMARY KEY,
    request_id TEXT NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
    step_order INT NOT NULL,
    decision VARCHAR(32) NOT NULL
        CHECK (decision IN ('approved', 'rejected', 'returned_for_correction', 'delegated')),
    actor_username VARCHAR(80) NOT NULL,
    actor_name VARCHAR(140) NOT NULL,
    comment TEXT NOT NULL,
    decided_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Administrative Inspection, Signed Releases & Encrypted Backups
CREATE TABLE IF NOT EXISTS frontend_error_reports (
    id TEXT PRIMARY KEY,
    module_key VARCHAR(64),
    route_path VARCHAR(200) NOT NULL,
    error_message TEXT NOT NULL,
    component_stack TEXT,
    user_agent VARCHAR(240),
    reported_by VARCHAR(140) NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'error' CHECK (severity IN ('warn', 'error', 'fatal')),
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS signed_release_proposals (
    id TEXT PRIMARY KEY,
    version_tag VARCHAR(64) NOT NULL,
    target_module VARCHAR(64) NOT NULL,
    change_summary TEXT NOT NULL,
    config_diff_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    staging_tests_passed BOOLEAN NOT NULL DEFAULT FALSE,
    security_scan_passed BOOLEAN NOT NULL DEFAULT FALSE,
    rollback_version_tag VARCHAR(64) NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'staging_review'
        CHECK (status IN ('staging_review', 'approved', 'deployed', 'rejected', 'rolled_back')),
    submitted_by VARCHAR(140) NOT NULL,
    approved_by VARCHAR(140),
    signature_digest CHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS encrypted_backup_snapshots (
    id TEXT PRIMARY KEY,
    snapshot_code VARCHAR(80) UNIQUE NOT NULL,
    encryption_cipher VARCHAR(40) NOT NULL DEFAULT 'AES-256-GCM',
    storage_target VARCHAR(200) NOT NULL,
    record_count INT NOT NULL DEFAULT 0,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    sha256_checksum CHAR(64) NOT NULL,
    verification_status VARCHAR(32) NOT NULL DEFAULT 'verified' CHECK (verification_status IN ('verified', 'restore_tested', 'corrupted')),
    created_by VARCHAR(140) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_global_institutions_tenant ON global_institutions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_global_people_tenant ON global_people(tenant_id);
CREATE INDEX IF NOT EXISTS idx_global_audit_tenant_time ON global_audit_events(tenant_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_dynamic_grants_subject ON dynamic_permission_grants(subject_username, module_key, status);
CREATE INDEX IF NOT EXISTS idx_approval_req_status ON approval_requests(status, operation_type);
CREATE INDEX IF NOT EXISTS idx_release_proposals_status ON signed_release_proposals(status, version_tag);
