import uuid
from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    create_engine,
    inspect,
    text,
)
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.types import JSON

from .config import get_settings


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class Base(DeclarativeBase):
    pass


# 1. users
class User(Base):
    __tablename__ = "users"
    id = Column(String(36), primary_key=True, default=new_uuid)
    username = Column(String(80), unique=True, nullable=False, index=True)
    email = Column(String(255), unique=True, nullable=True)
    phone = Column(String(40), nullable=True)
    password_hash = Column(Text, nullable=False)
    primary_role = Column(String(40), nullable=False, default="citizen")
    status = Column(String(24), nullable=False, default="active")
    mfa_enabled = Column(Boolean, nullable=False, default=False)
    failed_login_count = Column(Integer, nullable=False, default=0)
    locked_until = Column(DateTime(timezone=True), nullable=True)
    blocked_at = Column(DateTime(timezone=True), nullable=True)
    security_stage = Column(Integer, nullable=False, default=0)
    preferred_language = Column(String(8), nullable=False, default="om")
    last_login_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 2. user_profiles
class UserProfile(Base):
    __tablename__ = "user_profiles"
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    full_name = Column(String(200), nullable=False)
    region = Column(String(100), nullable=True)
    zone = Column(String(100), nullable=True)
    woreda = Column(String(100), nullable=True)
    organization = Column(String(200), nullable=True)
    avatar_url = Column(Text, nullable=True)
    bio = Column(Text, nullable=True)
    low_bandwidth_mode = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 3. roles
class Role(Base):
    __tablename__ = "roles"
    id = Column(String(36), primary_key=True, default=new_uuid)
    code = Column(String(40), unique=True, nullable=False)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)
    is_system = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 4. permissions
class Permission(Base):
    __tablename__ = "permissions"
    id = Column(String(36), primary_key=True, default=new_uuid)
    code = Column(String(80), unique=True, nullable=False)
    module = Column(String(60), nullable=False)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 5. user_roles
class UserRole(Base):
    __tablename__ = "user_roles"
    __table_args__ = (UniqueConstraint("user_id", "role_id", name="uq_user_role"),)
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role_id = Column(String(36), ForeignKey("roles.id", ondelete="CASCADE"), nullable=False)
    scope_institution_id = Column(String(36), nullable=True)
    granted_by = Column(String(36), nullable=True)
    granted_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 6. user_sessions
class UserSession(Base):
    __tablename__ = "user_sessions"
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    access_jti = Column(String(120), unique=True, nullable=False)
    refresh_token_hash = Column(String(255), unique=True, nullable=False)
    device_label = Column(String(160), nullable=True)
    ip_address = Column(String(64), nullable=True)
    user_agent = Column(Text, nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 7. identity_references
class IdentityReference(Base):
    __tablename__ = "identity_references"
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    identity_mode = Column(String(32), nullable=False, default="temporary_edu_id")
    fayda_ref_hash = Column(String(255), unique=True, nullable=True)
    fayda_masked_ref = Column(String(64), nullable=True)
    temporary_edu_id = Column(String(64), unique=True, nullable=True)
    verification_status = Column(String(32), nullable=False, default="PENDING")
    adapter_mode = Column(String(32), nullable=False, default="demo_test_adapter")
    verified_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 8. identity_verification_logs
class IdentityVerificationLog(Base):
    __tablename__ = "identity_verification_logs"
    id = Column(String(36), primary_key=True, default=new_uuid)
    identity_reference_id = Column(String(36), ForeignKey("identity_references.id", ondelete="SET NULL"), nullable=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    adapter_name = Column(String(80), nullable=False)
    simulated = Column(Boolean, nullable=False, default=True)
    outcome = Column(String(40), nullable=False)
    masked_reference = Column(String(64), nullable=True)
    details = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 9. institutions
class Institution(Base):
    __tablename__ = "institutions"
    id = Column(String(36), primary_key=True, default=new_uuid)
    institution_code = Column(String(40), unique=True, nullable=False)
    name = Column(String(220), nullable=False)
    education_level = Column(String(48), nullable=False)
    country = Column(String(80), nullable=False, default="Ethiopia")
    region = Column(String(100), nullable=True)
    city = Column(String(100), nullable=True)
    accreditation_status = Column(String(32), nullable=False, default="active")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 10. student_profiles
class StudentProfile(Base):
    __tablename__ = "student_profiles"
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), unique=True, nullable=True)
    created_by_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    identity_reference_id = Column(String(36), ForeignKey("identity_references.id", ondelete="SET NULL"), nullable=True)
    student_uuid = Column(String(64), unique=True, nullable=False, index=True)
    temporary_edu_id = Column(String(64), unique=True, nullable=True)
    full_name = Column(String(200), nullable=False)
    primary_institution_id = Column(String(36), ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    current_level = Column(String(48), nullable=False, default="secondary")
    nsid_adapter_status = Column(String(32), nullable=False, default="DEMO_LINKED")
    duplicate_guard_key = Column(String(255), unique=True, nullable=True)
    integrity_hash = Column(String(64), nullable=True)
    is_archived = Column(Boolean, nullable=False, default=False)
    archived_at = Column(DateTime(timezone=True), nullable=True)
    archive_reason = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 11. academic_records
class AcademicRecord(Base):
    __tablename__ = "academic_records"
    id = Column(String(36), primary_key=True, default=new_uuid)
    student_profile_id = Column(String(36), ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    institution_id = Column(String(36), ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    education_level = Column(String(48), nullable=False)
    program_name = Column(String(200), nullable=False)
    academic_year = Column(String(32), nullable=False)
    term_or_semester = Column(String(40), nullable=True)
    grade_or_gpa = Column(String(40), nullable=True)
    credits = Column(Numeric(6, 2), nullable=False, default=0)
    completion_status = Column(String(32), nullable=False, default="completed")
    metadata_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 12. education_credentials
class EducationCredential(Base):
    __tablename__ = "education_credentials"
    id = Column(String(36), primary_key=True, default=new_uuid)
    student_profile_id = Column(String(36), ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False)
    institution_id = Column(String(36), ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True)
    credential_code = Column(String(80), unique=True, nullable=False, index=True)
    credential_type = Column(String(48), nullable=False)
    title = Column(String(220), nullable=False)
    issued_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    recognition_notice = Column(
        Text,
        nullable=False,
        default="Receiving institutions determine international recognition.",
    )
    w3c_vc_json = Column(JSON, nullable=False, default=dict)
    public_summary = Column(JSON, nullable=False, default=dict)
    revoked = Column(Boolean, nullable=False, default=False)


# 13. credential_verifications
class CredentialVerification(Base):
    __tablename__ = "credential_verifications"
    id = Column(String(36), primary_key=True, default=new_uuid)
    credential_id = Column(String(36), ForeignKey("education_credentials.id", ondelete="CASCADE"), nullable=False)
    verification_code = Column(String(80), nullable=False)
    verifier_org = Column(String(160), nullable=True)
    verified_valid = Column(Boolean, nullable=False, default=True)
    qr_contains_pii = Column(Boolean, nullable=False, default=False)
    verified_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 14. communication_contacts
class CommunicationContact(Base):
    __tablename__ = "communication_contacts"
    __table_args__ = (UniqueConstraint("owner_user_id", "contact_user_id", name="uq_comm_contact"),)
    id = Column(String(36), primary_key=True, default=new_uuid)
    owner_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    contact_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    alias = Column(String(120), nullable=True)
    is_blocked = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 15. messages
class Message(Base):
    __tablename__ = "messages"
    id = Column(String(36), primary_key=True, default=new_uuid)
    sender_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    recipient_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    group_channel_id = Column(String(120), nullable=True)
    client_temp_id = Column(String(120), nullable=True)
    ciphertext_or_body = Column(Text, nullable=False)
    delivery_status = Column(String(24), nullable=False, default="delivered")
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    delivered_at = Column(DateTime(timezone=True), nullable=True)


# 16. call_sessions
class CallSession(Base):
    __tablename__ = "call_sessions"
    id = Column(String(36), primary_key=True, default=new_uuid)
    caller_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    callee_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    call_mode = Column(String(24), nullable=False, default="audio")
    transport_type = Column(String(32), nullable=False, default="webrtc_app_to_app")
    status = Column(String(24), nullable=False, default="ringing")
    recording_consent_caller = Column(Boolean, nullable=False, default=False)
    recording_consent_callee = Column(Boolean, nullable=False, default=False)
    started_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    ended_at = Column(DateTime(timezone=True), nullable=True)


# 17. device_registrations
class DeviceRegistration(Base):
    __tablename__ = "device_registrations"
    __table_args__ = (UniqueConstraint("user_id", "device_id", name="uq_user_device"),)
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    device_id = Column(String(120), nullable=False)
    platform = Column(String(32), nullable=False)
    device_name = Column(String(160), nullable=True)
    push_token = Column(Text, nullable=True)
    trusted = Column(Boolean, nullable=False, default=True)
    last_seen_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 18. notifications
class Notification(Base):
    __tablename__ = "notifications"
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    category = Column(String(48), nullable=False, default="system")
    title = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    read_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 19. consent_records
class ConsentRecord(Base):
    __tablename__ = "consent_records"
    __table_args__ = (UniqueConstraint("user_id", "consent_scope", name="uq_user_consent_scope"),)
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    consent_scope = Column(String(80), nullable=False)
    granted = Column(Boolean, nullable=False, default=True)
    purpose = Column(Text, nullable=False)
    granted_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    revoked_at = Column(DateTime(timezone=True), nullable=True)


# 20. audit_logs
class AuditLog(Base):
    __tablename__ = "audit_logs"
    id = Column(String(36), primary_key=True, default=new_uuid)
    actor_user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String(120), nullable=False)
    resource_type = Column(String(80), nullable=False)
    resource_id = Column(String(120), nullable=True)
    outcome = Column(String(32), nullable=False, default="success")
    metadata_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 21. password_reset_tokens (hashed, single-use, 15m expiry)
class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    token_hash = Column(String(128), unique=True, nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 22. owner_recovery_codes (hashed, single-use offline break-glass codes)
class OwnerRecoveryCode(Base):
    __tablename__ = "owner_recovery_codes"
    id = Column(String(36), primary_key=True, default=new_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    code_hash = Column(String(128), unique=True, nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


# 23. security_alert_outbox (deduplicated secret-free alerts with retry state)
class SecurityAlertOutbox(Base):
    __tablename__ = "security_alert_outbox"
    id = Column(String(36), primary_key=True, default=new_uuid)
    dedupe_key = Column(String(160), nullable=False, index=True)
    event_type = Column(String(80), nullable=False)
    severity = Column(String(20), nullable=False, default="warning")
    recipient_masked = Column(String(160), nullable=False)
    subject = Column(String(200), nullable=False)
    body = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="pending")
    attempts = Column(Integer, nullable=False, default=0)
    last_error = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    sent_at = Column(DateTime(timezone=True), nullable=True)


_settings = get_settings()
_connect_args = {"check_same_thread": False} if _settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(_settings.DATABASE_URL, connect_args=_connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, class_=Session)


def _apply_student_profile_migrations() -> None:
    inspector = inspect(engine)
    if "student_profiles" not in inspector.get_table_names():
        return
    is_pg = engine.dialect.name == "postgresql"
    existing = {col["name"] for col in inspector.get_columns("student_profiles")}
    statements = []
    if "created_by_user_id" not in existing:
        if is_pg:
            statements.append(
                "ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS "
                "created_by_user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL"
            )
        else:
            statements.append(
                "ALTER TABLE student_profiles ADD COLUMN created_by_user_id VARCHAR(36) "
                "REFERENCES users(id) ON DELETE SET NULL"
            )
    if "integrity_hash" not in existing:
        statements.append(
            "ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS integrity_hash VARCHAR(64)"
            if is_pg
            else "ALTER TABLE student_profiles ADD COLUMN integrity_hash VARCHAR(64)"
        )
    if "is_archived" not in existing:
        if is_pg:
            statements.append(
                "ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS "
                "is_archived BOOLEAN NOT NULL DEFAULT FALSE"
            )
        else:
            statements.append(
                "ALTER TABLE student_profiles ADD COLUMN is_archived BOOLEAN NOT NULL DEFAULT 0"
            )
    if "archived_at" not in existing:
        statements.append(
            "ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ"
            if is_pg
            else "ALTER TABLE student_profiles ADD COLUMN archived_at TIMESTAMP"
        )
    if "archive_reason" not in existing:
        statements.append(
            "ALTER TABLE student_profiles ADD COLUMN IF NOT EXISTS archive_reason TEXT"
            if is_pg
            else "ALTER TABLE student_profiles ADD COLUMN archive_reason TEXT"
        )
    statements.append(
        "CREATE INDEX IF NOT EXISTS ix_student_profiles_created_by_user_id "
        "ON student_profiles (created_by_user_id)"
    )
    with engine.begin() as conn:
        for stmt in statements:
            conn.execute(text(stmt))


def _apply_auth_security_migrations() -> None:
    inspector = inspect(engine)
    if "users" not in inspector.get_table_names():
        return
    is_pg = engine.dialect.name == "postgresql"
    existing = {col["name"] for col in inspector.get_columns("users")}
    statements = []
    if "failed_login_count" not in existing:
        statements.append(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_count INTEGER NOT NULL DEFAULT 0"
            if is_pg
            else "ALTER TABLE users ADD COLUMN failed_login_count INTEGER NOT NULL DEFAULT 0"
        )
    if "locked_until" not in existing:
        statements.append(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until TIMESTAMPTZ"
            if is_pg
            else "ALTER TABLE users ADD COLUMN locked_until TIMESTAMP"
        )
    if "blocked_at" not in existing:
        statements.append(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ"
            if is_pg
            else "ALTER TABLE users ADD COLUMN blocked_at TIMESTAMP"
        )
    if "security_stage" not in existing:
        statements.append(
            "ALTER TABLE users ADD COLUMN IF NOT EXISTS security_stage INTEGER NOT NULL DEFAULT 0"
            if is_pg
            else "ALTER TABLE users ADD COLUMN security_stage INTEGER NOT NULL DEFAULT 0"
        )
    if statements:
        with engine.begin() as conn:
            for stmt in statements:
                conn.execute(text(stmt))


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    _apply_student_profile_migrations()
    _apply_auth_security_migrations()
    db = SessionLocal()
    try:
        for code, name, desc in [
            ("national_admin", "National Platform Administrator", "Manages system health, module activation, costs, and accounts."),
            ("regional_admin", "Regional Coordinator", "Coordinates regional modules and institutions."),
            ("director", "Institution Director", "Approves enrollments and academic transfers."),
            ("registrar", "Academic Registrar", "Maintains academic records and credentials."),
            ("teacher", "Educator", "Manages courses and assessments."),
            ("student", "Student / Learner", "Owns Global Education Passport and academic records."),
            ("parent", "Parent / Guardian", "Authorized guardian view."),
            ("citizen", "Unified Citizen Account", "Standard ESN-X user."),
        ]:
            if not db.query(Role).filter(Role.code == code).first():
                db.add(Role(code=code, name=name, description=desc))
        if not db.query(Institution).first():
            db.add_all([
                Institution(
                    institution_code="ET-AAU-001",
                    name="Addis Ababa University",
                    education_level="university",
                    country="Ethiopia",
                    region="Addis Ababa",
                    city="Addis Ababa",
                ),
                Institution(
                    institution_code="ET-WLG-002",
                    name="Wollega University",
                    education_level="university",
                    country="Ethiopia",
                    region="Oromia",
                    city="Nekemte",
                ),
                Institution(
                    institution_code="INT-OXF-101",
                    name="Global Open Academic Consortium",
                    education_level="international_course",
                    country="International",
                    region="Europe",
                    city="Online",
                ),
            ])
        db.commit()
    finally:
        db.close()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
