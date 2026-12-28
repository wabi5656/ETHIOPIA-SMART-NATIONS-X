from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
import hmac
import secrets
import time
from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..core.config import get_settings
from ..core.database import (
    AuditLog,
    IdentityReference,
    OwnerRecoveryCode,
    PasswordResetToken,
    SecurityAlertOutbox,
    User,
    UserProfile,
    UserSession,
    get_db,
)
from ..core.security import (
    create_access_and_refresh_tokens,
    get_current_user,
    hash_password,
    hash_token,
    looks_like_raw_national_id,
    mask_identifier,
    require_roles,
    verify_password,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

_ip_failures: dict[str, deque[float]] = defaultdict(deque)
_GENERIC_LOGIN_ERROR = "Invalid username or password"
_GENERIC_RESET_MSG = "If an eligible account matches, a single-use reset link is sent via the verified email or SMS channel."
_GENERIC_USERNAME_HELP_MSG = "If a matching verified contact exists, a masked username hint is sent via email or SMS."


class RegisterPayload(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    password: str = Field(min_length=10, max_length=128)
    full_name: str = Field(min_length=2, max_length=200)
    email: str | None = None
    primary_role: str = "citizen"
    preferred_language: str = "om"


class LoginPayload(BaseModel):
    username: str
    password: str
    device_label: str | None = "web-browser"


class RefreshPayload(BaseModel):
    refresh_token: str


class PasswordResetRequestPayload(BaseModel):
    identifier: str = Field(min_length=2, max_length=160)


class PasswordResetConfirmPayload(BaseModel):
    reset_token: str = Field(min_length=8, max_length=200)
    new_password: str = Field(min_length=10, max_length=128)


class UsernameHelpPayload(BaseModel):
    email_or_phone: str = Field(min_length=3, max_length=160)


class OwnerRecoverPayload(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    recovery_code: str = Field(min_length=8, max_length=64)
    new_password: str = Field(min_length=10, max_length=128)


class ChangePasswordPayload(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=10, max_length=128)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return request.client.host if request.client else "unknown"


def _is_ip_rate_limited(ip: str, limit: int) -> bool:
    now = time.monotonic()
    bucket = _ip_failures[ip]
    while bucket and now - bucket[0] > 60:
        bucket.popleft()
    return len(bucket) >= max(1, limit)


def _record_ip_failure(ip: str) -> None:
    now = time.monotonic()
    bucket = _ip_failures[ip]
    while bucket and now - bucket[0] > 60:
        bucket.popleft()
    bucket.append(now)


def _is_owner_user(user: User | None) -> bool:
    if user is None:
        return False
    settings = get_settings()
    if settings.ESNX_OWNER_USERNAME and user.username.lower() == settings.ESNX_OWNER_USERNAME:
        return True
    if settings.ESNX_OWNER_EMAIL and user.email and user.email.lower() == settings.ESNX_OWNER_EMAIL:
        return True
    return user.primary_role == "national_admin"


def _enqueue_security_alert(
    db: Session,
    event_type: str,
    severity: str,
    recipient: str,
    subject: str,
    body: str,
    dedupe_key: str,
) -> None:
    settings = get_settings()
    if not settings.LOGIN_ALERTS_ENABLED:
        return
    cutoff = datetime.now(timezone.utc) - timedelta(minutes=10)
    existing = (
        db.query(SecurityAlertOutbox)
        .filter(
            SecurityAlertOutbox.dedupe_key == dedupe_key,
            SecurityAlertOutbox.created_at >= cutoff,
        )
        .first()
    )
    if existing:
        return
    db.add(
        SecurityAlertOutbox(
            dedupe_key=dedupe_key,
            event_type=event_type,
            severity=severity,
            recipient_masked=mask_identifier(recipient or settings.SECURITY_ALERT_EMAIL or "owner-security"),
            subject=subject[:200],
            body=body,
            status="pending",
        )
    )


def _revoke_all_user_sessions(db: Session, user_id: str, now: datetime) -> None:
    db.query(UserSession).filter(
        UserSession.user_id == user_id,
        UserSession.revoked_at.is_(None),
    ).update({"revoked_at": now})


def _validate_strong_password(password: str, username: str = "") -> str | None:
    if len(password) < 10:
        return "Password must be at least 10 characters long."
    if not any(c.isupper() for c in password):
        return "Password must include an uppercase letter."
    if not any(c.islower() for c in password):
        return "Password must include a lowercase letter."
    if not any(c.isdigit() for c in password):
        return "Password must include a number."
    if not any(not c.isalnum() for c in password):
        return "Password must include a symbol."
    if username and len(username.strip()) >= 3 and username.strip().lower() in password.lower():
        return "Password must not contain your username."
    return None


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_account(payload: RegisterPayload, db: Session = Depends(get_db)):
    clean_username = payload.username.strip()
    if looks_like_raw_national_id(clean_username):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Raw Fayda or National ID numbers cannot be used as usernames.",
        )
    pw_err = _validate_strong_password(payload.password, clean_username)
    if pw_err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=pw_err)
    if db.query(User).filter(User.username == clean_username).first():
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Username already registered")

    # Public signup NEVER grants owner/admin privileges
    safe_role = payload.primary_role if payload.primary_role in {"citizen", "student", "teacher", "parent"} else "citizen"
    user = User(
        username=clean_username,
        email=payload.email.strip().lower() if payload.email else None,
        password_hash=hash_password(payload.password),
        primary_role=safe_role,
        preferred_language=payload.preferred_language if payload.preferred_language in {"om", "en", "am"} else "om",
    )
    db.add(user)
    db.flush()

    db.add(UserProfile(user_id=user.id, full_name=payload.full_name.strip()))
    db.add(IdentityReference(user_id=user.id, identity_mode="temporary_edu_id", verification_status="PENDING"))
    db.add(AuditLog(actor_user_id=user.id, action="auth.register", resource_type="user", resource_id=user.id))
    db.commit()

    tokens = create_access_and_refresh_tokens(user, db)
    return {
        **tokens,
        "user": {
            "id": user.id,
            "username": user.username,
            "role": user.primary_role,
            "full_name": payload.full_name.strip(),
            "preferred_language": user.preferred_language,
        },
        "authorized_services": ["identity", "education", "passport", "communication"],
    }


@router.post("/login")
def login_account(payload: LoginPayload, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    ip = _client_ip(request)
    if _is_ip_rate_limited(ip, settings.LOGIN_IP_RATE_LIMIT_PER_MINUTE):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many sign-in attempts from this network. Please wait and try again.",
        )

    normalized_username = payload.username.strip()
    now = datetime.now(timezone.utc)

    # Row lock in PostgreSQL transactions so concurrent login failures cannot drift counters
    query = db.query(User).filter(User.username == normalized_username)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()
    user = query.first()

    is_owner = _is_owner_user(user)
    if user is not None:
        locked_until = _as_utc(user.locked_until)
        if not is_owner and user.blocked_at is not None:
            _record_ip_failure(ip)
            db.add(
                AuditLog(
                    actor_user_id=user.id,
                    action="auth.failed",
                    resource_type="user",
                    resource_id=user.id,
                    outcome="blocked",
                    metadata_json={"ip": ip},
                )
            )
            db.commit()
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_GENERIC_LOGIN_ERROR)
        if locked_until and locked_until > now:
            retry_seconds = max(1, int((locked_until - now).total_seconds()))
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Account temporarily locked due to repeated failed attempts. Please wait before trying again.",
                headers={"Retry-After": str(retry_seconds)},
            )

    if not user or not verify_password(payload.password, user.password_hash):
        _record_ip_failure(ip)
        if user is not None and settings.LOGIN_LOCKOUT_ENABLED:
            stage = int(user.security_stage or 0)
            failures = int(user.failed_login_count or 0) + 1
            ua = (request.headers.get("user-agent") or "unknown")[:120]

            if is_owner:
                # Owner account is NEVER permanently blocked at account level
                if failures >= settings.LOGIN_LOCKOUT_1_MAX_FAILURES:
                    cooldown_mins = settings.LOGIN_LOCKOUT_1_MINUTES
                    user.locked_until = now + timedelta(minutes=cooldown_mins)
                    user.failed_login_count = 0
                    user.security_stage = min(stage + 1, 3)
                    db.add(
                        AuditLog(
                            actor_user_id=user.id,
                            action="auth.locked",
                            resource_type="user",
                            resource_id=user.id,
                            outcome="owner_temp_cooldown",
                            metadata_json={"ip": ip, "stage": user.security_stage, "minutes": cooldown_mins},
                        )
                    )
                    _enqueue_security_alert(
                        db,
                        event_type="auth.owner.suspicious",
                        severity="critical",
                        recipient=user.email or settings.SECURITY_ALERT_EMAIL,
                        subject="Owner Sign-In Protection Triggered",
                        body=(
                            f"Repeated failed sign-in attempts detected for {mask_identifier(user.username)} "
                            f"at {now.isoformat()} from IP {ip} ({ua}). Temporary {cooldown_mins}m cooldown applied; "
                            f"account remains unblocked for owner recovery."
                        ),
                        dedupe_key=f"owner-lock:{user.id}:{now.strftime('%Y-%m-%d-%H')}",
                    )
                else:
                    user.failed_login_count = failures
                    db.add(
                        AuditLog(
                            actor_user_id=user.id,
                            action="auth.failed",
                            resource_type="user",
                            resource_id=user.id,
                            outcome="failure",
                            metadata_json={"ip": ip, "stage": stage, "failures": failures},
                        )
                    )
            else:
                lock_minutes = 0
                should_block = False
                if stage == 0 and failures >= settings.LOGIN_LOCKOUT_1_MAX_FAILURES:
                    lock_minutes = settings.LOGIN_LOCKOUT_1_MINUTES
                    user.security_stage = 1
                    user.failed_login_count = 0
                elif stage == 1 and failures >= settings.LOGIN_LOCKOUT_2_MAX_FAILURES:
                    lock_minutes = settings.LOGIN_LOCKOUT_2_MINUTES
                    user.security_stage = 2
                    user.failed_login_count = 0
                elif stage == 2 and failures >= settings.LOGIN_LOCKOUT_3_MAX_FAILURES:
                    lock_minutes = settings.LOGIN_LOCKOUT_3_MINUTES
                    user.security_stage = 3
                    user.failed_login_count = 0
                elif stage >= 3 and failures >= settings.LOGIN_LOCKOUT_FINAL_FAILURES:
                    should_block = True
                    user.blocked_at = now
                    user.status = "blocked"
                    user.failed_login_count = failures
                else:
                    user.failed_login_count = failures

                if should_block:
                    db.add(
                        AuditLog(
                            actor_user_id=user.id,
                            action="auth.blocked",
                            resource_type="user",
                            resource_id=user.id,
                            outcome="blocked_admin_review",
                            metadata_json={"ip": ip, "stage": stage, "failures": failures},
                        )
                    )
                    _enqueue_security_alert(
                        db,
                        event_type="auth.blocked",
                        severity="critical",
                        recipient=settings.SECURITY_ALERT_EMAIL or user.email or "owner-security",
                        subject="User Account Blocked After Escalated Failures",
                        body=(
                            f"Account {mask_identifier(user.username)} was blocked pending admin review "
                            f"at {now.isoformat()} from IP {ip} ({ua})."
                        ),
                        dedupe_key=f"blocked:{user.id}",
                    )
                elif lock_minutes > 0:
                    user.locked_until = now + timedelta(minutes=lock_minutes)
                    db.add(
                        AuditLog(
                            actor_user_id=user.id,
                            action="auth.locked",
                            resource_type="user",
                            resource_id=user.id,
                            outcome="temporary_lock",
                            metadata_json={"ip": ip, "stage": user.security_stage, "minutes": lock_minutes},
                        )
                    )
                else:
                    db.add(
                        AuditLog(
                            actor_user_id=user.id,
                            action="auth.failed",
                            resource_type="user",
                            resource_id=user.id,
                            outcome="failure",
                            metadata_json={"ip": ip, "stage": stage, "failures": failures},
                        )
                    )
            db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_GENERIC_LOGIN_ERROR)

    if user.status != "active":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=_GENERIC_LOGIN_ERROR)

    # Reset staged lockout sequence after verified login
    user.failed_login_count = 0
    user.locked_until = None
    user.security_stage = 0
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    db.add(AuditLog(actor_user_id=user.id, action="auth.login", resource_type="user", resource_id=user.id, metadata_json={"ip": ip}))
    tokens = create_access_and_refresh_tokens(user, db, payload.device_label)
    return {
        **tokens,
        "user": {
            "id": user.id,
            "username": user.username,
            "role": user.primary_role,
            "full_name": profile.full_name if profile else user.username,
            "preferred_language": user.preferred_language,
        },
        "authorized_services": ["identity", "education", "passport", "communication"],
    }


@router.post("/password-reset/request")
def request_password_reset(payload: PasswordResetRequestPayload, request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    ip = _client_ip(request)
    if _is_ip_rate_limited(ip, settings.LOGIN_IP_RATE_LIMIT_PER_MINUTE):
        return {"ok": True, "message": _GENERIC_RESET_MSG}

    clean = payload.identifier.strip().lower()
    now = datetime.now(timezone.utc)
    user = db.query(User).filter((User.username == payload.identifier.strip()) | (User.email == clean)).first()
    if user:
        raw_token = secrets.token_urlsafe(32)
        token_hash = hash_token(raw_token)
        expires_at = now + timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES)
        # Invalidate prior unused tokens for this user
        db.query(PasswordResetToken).filter(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        ).update({"used_at": now})
        db.add(PasswordResetToken(user_id=user.id, token_hash=token_hash, expires_at=expires_at))
        db.add(
            AuditLog(
                actor_user_id=user.id,
                action="auth.reset.requested",
                resource_type="user",
                resource_id=user.id,
                metadata_json={"ip": ip},
            )
        )
        _enqueue_security_alert(
            db,
            event_type="auth.reset.requested",
            severity="info",
            recipient=user.email or settings.SECURITY_ALERT_EMAIL,
            subject="Password Reset Requested",
            body=(
                f"A single-use password reset link was requested for {mask_identifier(user.username)} "
                f"at {now.isoformat()} from IP {ip}. Link expires in {settings.PASSWORD_RESET_EXPIRE_MINUTES} minutes. "
                f"(Never log or expose raw reset tokens in API responses.)"
            ),
            dedupe_key=f"reset:{user.id}:{now.strftime('%Y-%m-%d-%H-%M')}",
        )
        db.commit()

    # Never disclose account existence or raw reset tokens in API responses
    return {"ok": True, "message": _GENERIC_RESET_MSG}


@router.post("/password-reset/confirm")
def confirm_password_reset(payload: PasswordResetConfirmPayload, request: Request, db: Session = Depends(get_db)):
    ip = _client_ip(request)
    token_hash = hash_token(payload.reset_token.strip())
    now = datetime.now(timezone.utc)
    record = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token_hash == token_hash, PasswordResetToken.used_at.is_(None))
        .first()
    )
    if not record or not hmac.compare_digest(record.token_hash, token_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token")
    expires_at = _as_utc(record.expires_at)
    if not expires_at or expires_at < now:
        record.used_at = now
        db.commit()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token")

    user = db.query(User).filter(User.id == record.user_id).first()
    if not user:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid or expired reset token")
    pw_err = _validate_strong_password(payload.new_password, user.username)
    if pw_err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=pw_err)

    user.password_hash = hash_password(payload.new_password)
    user.failed_login_count = 0
    user.locked_until = None
    user.security_stage = 0
    record.used_at = now
    _revoke_all_user_sessions(db, user.id, now)
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action="auth.reset.completed",
            resource_type="user",
            resource_id=user.id,
            metadata_json={"ip": ip},
        )
    )
    db.commit()
    return {"ok": True, "message": "Password updated. Please sign in with your new password."}


@router.post("/username-help")
def request_username_help(payload: UsernameHelpPayload, request: Request, db: Session = Depends(get_db)):
    ip = _client_ip(request)
    clean = payload.email_or_phone.strip().lower()
    now = datetime.now(timezone.utc)
    user = db.query(User).filter((User.email == clean) | (User.phone == payload.email_or_phone.strip())).first()
    if user:
        masked = mask_identifier(user.username)
        db.add(
            AuditLog(
                actor_user_id=user.id,
                action="auth.username_help.requested",
                resource_type="user",
                resource_id=user.id,
                metadata_json={"ip": ip},
            )
        )
        _enqueue_security_alert(
            db,
            event_type="auth.username_help",
            severity="info",
            recipient=user.email or user.phone or "verified-contact",
            subject="Account Username Hint",
            body=f"Your masked username hint is {masked}. Requested at {now.isoformat()} from IP {ip}.",
            dedupe_key=f"username-help:{user.id}:{now.strftime('%Y-%m-%d-%H')}",
        )
        db.commit()
    return {"ok": True, "message": _GENERIC_USERNAME_HELP_MSG}


@router.post("/owner-recovery/generate")
def generate_owner_recovery_codes(
    current_user: User = Depends(require_roles(["national_admin"])),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    db.query(OwnerRecoveryCode).filter(
        OwnerRecoveryCode.user_id == current_user.id,
        OwnerRecoveryCode.used_at.is_(None),
    ).update({"used_at": now})
    plain_codes = [f"ESNX-{secrets.token_hex(3).upper()}-{secrets.token_hex(3).upper()}" for _ in range(8)]
    for code in plain_codes:
        db.add(OwnerRecoveryCode(user_id=current_user.id, code_hash=hash_token(code)))
    db.add(
        AuditLog(
            actor_user_id=current_user.id,
            action="auth.owner.recovery_codes_generated",
            resource_type="user",
            resource_id=current_user.id,
            metadata_json={"count": len(plain_codes)},
        )
    )
    db.commit()
    return {"ok": True, "codes": plain_codes, "note": "Store these single-use recovery codes offline."}


@router.post("/owner-recovery/recover")
def recover_owner_account(payload: OwnerRecoverPayload, request: Request, db: Session = Depends(get_db)):
    ip = _client_ip(request)
    now = datetime.now(timezone.utc)
    user = db.query(User).filter(User.username == payload.username.strip()).first()
    if not user or not _is_owner_user(user):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid recovery credentials")

    code_hash = hash_token(payload.recovery_code.strip().upper())
    rec = (
        db.query(OwnerRecoveryCode)
        .filter(
            OwnerRecoveryCode.user_id == user.id,
            OwnerRecoveryCode.code_hash == code_hash,
            OwnerRecoveryCode.used_at.is_(None),
        )
        .first()
    )
    if not rec or not hmac.compare_digest(rec.code_hash, code_hash):
        _record_ip_failure(ip)
        db.add(
            AuditLog(
                actor_user_id=user.id,
                action="auth.owner.recovery",
                resource_type="user",
                resource_id=user.id,
                outcome="failed",
                metadata_json={"ip": ip},
            )
        )
        db.commit()
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid recovery credentials")

    pw_err = _validate_strong_password(payload.new_password, user.username)
    if pw_err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=pw_err)

    rec.used_at = now
    user.password_hash = hash_password(payload.new_password)
    user.failed_login_count = 0
    user.locked_until = None
    user.blocked_at = None
    user.security_stage = 0
    user.status = "active"
    _revoke_all_user_sessions(db, user.id, now)
    db.add(
        AuditLog(
            actor_user_id=user.id,
            action="auth.owner.recovery",
            resource_type="user",
            resource_id=user.id,
            outcome="success",
            metadata_json={"ip": ip},
        )
    )
    _enqueue_security_alert(
        db,
        event_type="auth.owner.recovery",
        severity="critical",
        recipient=user.email or get_settings().SECURITY_ALERT_EMAIL,
        subject="Owner Recovery Code Used",
        body=f"An offline recovery code restored access for {mask_identifier(user.username)} at {now.isoformat()} from IP {ip}.",
        dedupe_key=f"owner-recovery:{user.id}:{now.strftime('%Y-%m-%d-%H-%M')}",
    )
    db.commit()
    return {"ok": True, "message": "Owner account recovered and unlocked. Sign in with your new password."}


@router.post("/change-password")
def change_password(
    payload: ChangePasswordPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.current_password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Current password is incorrect")
    pw_err = _validate_strong_password(payload.new_password, current_user.username)
    if pw_err:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=pw_err)
    now = datetime.now(timezone.utc)
    current_user.password_hash = hash_password(payload.new_password)
    _revoke_all_user_sessions(db, current_user.id, now)
    db.add(AuditLog(actor_user_id=current_user.id, action="auth.password.changed", resource_type="user", resource_id=current_user.id))
    db.commit()
    tokens = create_access_and_refresh_tokens(current_user, db, "password-change-session")
    return {"ok": True, **tokens}


@router.get("/security/blocked-accounts")
def list_blocked_accounts(
    _: User = Depends(require_roles(["national_admin"])),
    db: Session = Depends(get_db),
):
    rows = db.query(User).filter((User.blocked_at.is_not(None)) | (User.status == "blocked")).all()
    return {
        "blocked": [
            {
                "id": u.id,
                "username": u.username,
                "role": u.primary_role,
                "security_stage": u.security_stage,
                "blocked_at": u.blocked_at.isoformat() if u.blocked_at else None,
            }
            for u in rows
        ]
    }


@router.post("/security/unblock/{user_id}")
def unblock_account(
    user_id: str,
    admin: User = Depends(require_roles(["national_admin"])),
    db: Session = Depends(get_db),
):
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    target.blocked_at = None
    target.locked_until = None
    target.failed_login_count = 0
    target.security_stage = 0
    target.status = "active"
    db.add(
        AuditLog(
            actor_user_id=admin.id,
            action="auth.account.unblocked",
            resource_type="user",
            resource_id=target.id,
            metadata_json={"unblocked_by": admin.username},
        )
    )
    db.commit()
    return {"ok": True, "user_id": target.id, "status": "active"}


@router.post("/refresh")
def rotate_refresh_token(payload: RefreshPayload, db: Session = Depends(get_db)):
    hashed = hash_token(payload.refresh_token)
    session = db.query(UserSession).filter(UserSession.refresh_token_hash == hashed).first()
    if not session or session.revoked_at is not None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token invalid or revoked")

    now = datetime.now(timezone.utc)
    expires_at = _as_utc(session.expires_at)
    if not expires_at or expires_at < now:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Refresh token expired")

    user = db.query(User).filter(User.id == session.user_id, User.status == "active").first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User unavailable")

    session.revoked_at = now
    db.commit()
    return create_access_and_refresh_tokens(user, db, session.device_label)


@router.post("/logout")
def logout_current_session(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    _revoke_all_user_sessions(db, current_user.id, now)
    db.add(AuditLog(actor_user_id=current_user.id, action="auth.logout", resource_type="user", resource_id=current_user.id))
    db.commit()
    return {"revoked": True}
