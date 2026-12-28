import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Iterable

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .config import get_settings
from .database import User, UserSession, get_db

_ph = PasswordHasher()
_bearer = HTTPBearer(auto_error=False)

ADMIN_ROLES = {"national_admin", "regional_admin"}
INSTITUTION_STAFF_ROLES = {"national_admin", "regional_admin", "director", "registrar", "teacher"}


def hash_password(password: str) -> str:
    return _ph.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _ph.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def hash_identity_ref(raw_ref: str) -> str:
    settings = get_settings()
    return hashlib.sha256(f"{settings.JWT_SECRET}:{raw_ref.strip()}".encode("utf-8")).hexdigest()


def mask_identifier(raw_value: str) -> str:
    cleaned = raw_value.strip()
    if len(cleaned) <= 4:
        return "****"
    return f"{cleaned[:3]}{'*' * max(4, len(cleaned) - 7)}{cleaned[-4:]}"


def looks_like_raw_national_id(username: str) -> bool:
    digits_only = "".join(ch for ch in username if ch.isdigit())
    cleaned = username.strip().upper()
    if cleaned.startswith("FIN-") or cleaned.startswith("FAN-") or cleaned.startswith("FAYDA-"):
        return True
    return len(digits_only) >= 10 and len(digits_only) >= len(cleaned) * 0.7


def create_access_and_refresh_tokens(user: User, db: Session, device_label: str | None = None) -> dict:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    jti = str(uuid.uuid4())
    refresh_plain = secrets.token_urlsafe(48)
    access_exp = now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    refresh_exp = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    access_token = jwt.encode(
        {
            "sub": user.id,
            "username": user.username,
            "role": user.primary_role,
            "jti": jti,
            "type": "access",
            "exp": int(access_exp.timestamp()),
            "iat": int(now.timestamp()),
        },
        settings.JWT_SECRET,
        algorithm="HS256",
    )

    session = UserSession(
        user_id=user.id,
        access_jti=jti,
        refresh_token_hash=hash_token(refresh_plain),
        device_label=device_label or "web-client",
        expires_at=refresh_exp,
    )
    db.add(session)
    user.last_login_at = now
    db.commit()

    return {
        "access_token": access_token,
        "refresh_token": refresh_plain,
        "token_type": "bearer",
        "expires_in_seconds": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        "session_jti": jti,
    }


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
        )
    settings = get_settings()
    try:
        payload = jwt.decode(credentials.credentials, settings.JWT_SECRET, algorithms=["HS256"])
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token",
        ) from exc

    if payload.get("type") != "access":
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token type")

    jti = payload.get("jti")
    user_id = payload.get("sub")
    session = (
        db.query(UserSession)
        .filter(UserSession.access_jti == jti, UserSession.revoked_at.is_(None))
        .first()
    )
    if not session:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session revoked or expired")

    user = db.query(User).filter(User.id == user_id, User.status == "active").first()
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User account inactive or missing")
    return user


def require_roles(allowed_roles: Iterable[str]):
    allowed = set(allowed_roles)

    def _checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.primary_role not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient role permissions for this resource",
            )
        return current_user

    return _checker


def enforce_owner_privacy_boundary(resource_kind: str) -> None:
    """
    Platform Owners and System Admins manage health, modules, backups, and cost metrics,
    but NEVER gain unrestricted read access to private messages, private call contents,
    passwords, or confidential identity documents of other users.
    """
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail=f"PRIVACY_BOUNDARY: Platform owners and admins cannot access private {resource_kind}.",
    )
