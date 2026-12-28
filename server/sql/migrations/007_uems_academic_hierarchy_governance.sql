-- ESN-X & UEMS X Migration 007:
-- Smart Student Academic Management, Multi-Level Admin Hierarchy, Immutable Central Archive,
-- Master Module Governance & RBAC Distribution, and Support Center

CREATE TABLE IF NOT EXISTS student_photos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_uuid UUID NOT NULL UNIQUE,
    photo_data_url TEXT NOT NULL,
    mime_type VARCHAR(64) NOT NULL DEFAULT 'image/png',
    uploaded_by VARCHAR(140) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS assessment_configurations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id VARCHAR(64) NOT NULL,
    academic_year VARCHAR(32) NOT NULL,
    name VARCHAR(120) NOT NULL,
    total_scale INT NOT NULL CHECK (total_scale IN (40, 60, 100)),
    assessment_max NUMERIC(5,2) NOT NULL DEFAULT 5,
    quiz_max NUMERIC(5,2) NOT NULL DEFAULT 5,
    class_activity_max NUMERIC(5,2) NOT NULL DEFAULT 10,
    examination_max NUMERIC(5,2) NOT NULL DEFAULT 5,
    presentation_max NUMERIC(5,2) NOT NULL DEFAULT 10,
    project_max NUMERIC(5,2) NOT NULL DEFAULT 5,
    updated_by VARCHAR(140) NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS grading_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    min_score NUMERIC(5,2) NOT NULL,
    max_score NUMERIC(5,2) NOT NULL,
    label VARCHAR(64) NOT NULL,
    letter_grade VARCHAR(8) NOT NULL,
    gpa_points NUMERIC(3,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS mark_transfer_sheets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id VARCHAR(64) NOT NULL,
    student_uuid UUID NOT NULL,
    subject_id VARCHAR(64) NOT NULL,
    academic_year VARCHAR(32) NOT NULL,
    term VARCHAR(48) NOT NULL,
    assessment VARCHAR(64) NOT NULL,
    ca_assessment NUMERIC(5,2),
    ca_quiz NUMERIC(5,2),
    ca_class_activity NUMERIC(5,2),
    ca_examination NUMERIC(5,2),
    ca_presentation NUMERIC(5,2),
    ca_project NUMERIC(5,2),
    mid_score NUMERIC(5,2),
    final_score NUMERIC(5,2),
    score NUMERIC(6,2) NOT NULL,
    max_score NUMERIC(6,2) NOT NULL,
    submission_status VARCHAR(24) NOT NULL DEFAULT 'draft'
        CHECK (submission_status IN ('draft', 'submitted', 'approved', 'rejected')),
    rejection_reason TEXT,
    previous_score NUMERIC(6,2),
    entered_by VARCHAR(140) NOT NULL,
    approved_by VARCHAR(140),
    approved_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_behavior_observations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id VARCHAR(64) NOT NULL,
    student_uuid UUID NOT NULL,
    character_grade CHAR(1) NOT NULL CHECK (character_grade IN ('A', 'B', 'C')),
    subject_or_context VARCHAR(120) NOT NULL,
    factual_note TEXT NOT NULL,
    follow_up TEXT,
    review_status VARCHAR(32) NOT NULL DEFAULT 'pending'
        CHECK (review_status IN ('pending', 'approved', 'rejected', 'correction_requested')),
    include_in_official_docs BOOLEAN NOT NULL DEFAULT FALSE,
    student_feedback TEXT,
    entered_by VARCHAR(140) NOT NULL,
    reviewed_by VARCHAR(140),
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS student_id_cards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    card_number VARCHAR(64) NOT NULL UNIQUE,
    verification_code VARCHAR(64) NOT NULL UNIQUE,
    student_uuid UUID NOT NULL,
    school_id VARCHAR(64) NOT NULL,
    grade_level VARCHAR(48) NOT NULL,
    section VARCHAR(16) NOT NULL,
    academic_year VARCHAR(32) NOT NULL,
    issued_by VARCHAR(140) NOT NULL,
    issued_at DATE NOT NULL DEFAULT CURRENT_DATE,
    expires_at DATE NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'revoked'))
);

CREATE TABLE IF NOT EXISTS admin_hierarchy_nodes (
    admin_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(32) NOT NULL UNIQUE,
    full_name VARCHAR(140) NOT NULL,
    email VARCHAR(160) NOT NULL UNIQUE,
    role_title VARCHAR(100) NOT NULL,
    scope_type VARCHAR(24) NOT NULL CHECK (scope_type IN ('GLOBAL', 'REGION', 'ZONE', 'CITY', 'SCHOOL')),
    scope_name VARCHAR(120) NOT NULL,
    parent_admin_uuid UUID REFERENCES admin_hierarchy_nodes(admin_uuid),
    hierarchy_level INT NOT NULL DEFAULT 0,
    hierarchy_path JSONB NOT NULL DEFAULT '[]'::jsonb,
    delegation_granted_by_a BOOLEAN NOT NULL DEFAULT FALSE,
    can_create_sub_admins BOOLEAN NOT NULL DEFAULT FALSE,
    status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'
        CHECK (status IN ('ACTIVE', 'PENDING_APPROVAL', 'SUSPENDED', 'REVOKED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_creation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requested_by_admin_uuid UUID NOT NULL REFERENCES admin_hierarchy_nodes(admin_uuid),
    proposed_parent_admin_uuid UUID NOT NULL REFERENCES admin_hierarchy_nodes(admin_uuid),
    proposed_code VARCHAR(32) NOT NULL,
    full_name VARCHAR(140) NOT NULL,
    email VARCHAR(160) NOT NULL,
    role_title VARCHAR(100) NOT NULL,
    scope_type VARCHAR(24) NOT NULL,
    scope_name VARCHAR(120) NOT NULL,
    can_create_sub_admins_requested BOOLEAN NOT NULL DEFAULT FALSE,
    justification TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING_ADMIN_A_APPROVAL'
        CHECK (status IN ('PENDING_ADMIN_A_APPROVAL', 'APPROVED', 'REJECTED')),
    reviewed_by_admin_uuid UUID,
    review_note TEXT,
    created_admin_uuid UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS hierarchical_comments (
    comment_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_comment_uuid UUID REFERENCES hierarchical_comments(comment_uuid),
    thread_root_uuid UUID NOT NULL,
    sender_admin_uuid UUID NOT NULL REFERENCES admin_hierarchy_nodes(admin_uuid),
    sender_hierarchy_path JSONB NOT NULL,
    recipient_chain JSONB NOT NULL,
    subject VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    category VARCHAR(32) NOT NULL DEFAULT 'GENERAL',
    priority VARCHAR(16) NOT NULL DEFAULT 'NORMAL',
    status VARCHAR(32) NOT NULL DEFAULT 'SUBMITTED',
    local_soft_deleted BOOLEAN NOT NULL DEFAULT FALSE,
    local_deleted_by VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS central_comment_archive (
    archive_event_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    comment_uuid UUID NOT NULL,
    thread_root_uuid UUID NOT NULL,
    action_type VARCHAR(32) NOT NULL,
    actor_admin_uuid UUID NOT NULL,
    actor_code VARCHAR(32) NOT NULL,
    recipient_chain JSONB NOT NULL,
    payload_snapshot JSONB NOT NULL,
    payload_sha256 CHAR(64) NOT NULL,
    previous_archive_hash CHAR(64) NOT NULL,
    event_hash CHAR(64) NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_type VARCHAR(64) NOT NULL,
    entity_uuid UUID NOT NULL,
    delivery_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
        CHECK (delivery_status IN ('PENDING', 'DELIVERED', 'FAILED')),
    attempts INT NOT NULL DEFAULT 0,
    last_attempt_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS module_governance_registry (
    module_key VARCHAR(64) PRIMARY KEY,
    display_name VARCHAR(160) NOT NULL,
    category VARCHAR(32) NOT NULL,
    route_path VARCHAR(160) NOT NULL UNIQUE,
    lifecycle_status VARCHAR(32) NOT NULL DEFAULT 'DEVELOPMENT',
    tests_passed BOOLEAN NOT NULL DEFAULT FALSE,
    security_approved BOOLEAN NOT NULL DEFAULT FALSE,
    approved_by VARCHAR(140),
    approved_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS module_rbac_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignee_account_id VARCHAR(64),
    assignee_username VARCHAR(80) NOT NULL,
    assignee_admin_uuid UUID,
    module_key VARCHAR(64) NOT NULL REFERENCES module_governance_registry(module_key),
    permissions JSONB NOT NULL DEFAULT '["VIEW"]'::jsonb,
    scope_region VARCHAR(80),
    expires_at TIMESTAMPTZ,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    assigned_by VARCHAR(140) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_tickets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_code VARCHAR(32) NOT NULL UNIQUE,
    creator_account_id VARCHAR(64) NOT NULL,
    creator_username VARCHAR(80) NOT NULL,
    creator_name VARCHAR(140) NOT NULL,
    category VARCHAR(32) NOT NULL,
    related_module_key VARCHAR(64),
    priority VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
    subject VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_USER', 'RESOLVED', 'CLOSED')),
    assigned_officer_id VARCHAR(64),
    assigned_officer_name VARCHAR(140),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS support_ticket_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    sender_account_id VARCHAR(64) NOT NULL,
    sender_name VARCHAR(140) NOT NULL,
    sender_role VARCHAR(40) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
