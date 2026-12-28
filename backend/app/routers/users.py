from datetime import datetime, timezone
from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..core.database import ConsentRecord, DeviceRegistration, User, UserProfile, get_db
from ..core.security import get_current_user

router = APIRouter(prefix="/users", tags=["Users"])


class ProfileUpdatePayload(BaseModel):
    full_name: str | None = None
    region: str | None = None
    zone: str | None = None
    woreda: str | None = None
    low_bandwidth_mode: bool | None = None


class ConsentUpdatePayload(BaseModel):
    consent_scope: str
    granted: bool
    purpose: str = "User controlled data exchange"


@router.get("/me")
def get_my_account(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    consents = db.query(ConsentRecord).filter(ConsentRecord.user_id == current_user.id).all()
    return {
        "id": current_user.id,
        "username": current_user.username,
        "email": current_user.email,
        "role": current_user.primary_role,
        "preferred_language": current_user.preferred_language,
        "profile": {
            "full_name": profile.full_name if profile else current_user.username,
            "region": profile.region if profile else None,
            "zone": profile.zone if profile else None,
            "woreda": profile.woreda if profile else None,
            "low_bandwidth_mode": profile.low_bandwidth_mode if profile else False,
        },
        "authorized_services": ["identity", "education", "passport", "communication"],
        "consents": [
            {"scope": c.consent_scope, "granted": c.granted, "purpose": c.purpose}
            for c in consents
        ],
    }


@router.patch("/me/profile")
def update_my_profile(
    payload: ProfileUpdatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if not profile:
        profile = UserProfile(user_id=current_user.id, full_name=payload.full_name or current_user.username)
        db.add(profile)
    if payload.full_name is not None:
        profile.full_name = payload.full_name.strip()
    if payload.region is not None:
        profile.region = payload.region
    if payload.zone is not None:
        profile.zone = payload.zone
    if payload.woreda is not None:
        profile.woreda = payload.woreda
    if payload.low_bandwidth_mode is not None:
        profile.low_bandwidth_mode = payload.low_bandwidth_mode
    db.commit()
    return {"updated": True, "full_name": profile.full_name}


@router.post("/me/consent")
def upsert_consent(
    payload: ConsentUpdatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    record = (
        db.query(ConsentRecord)
        .filter(ConsentRecord.user_id == current_user.id, ConsentRecord.consent_scope == payload.consent_scope)
        .first()
    )
    now = datetime.now(timezone.utc)
    if not record:
        record = ConsentRecord(
            user_id=current_user.id,
            consent_scope=payload.consent_scope,
            granted=payload.granted,
            purpose=payload.purpose,
            granted_at=now,
            revoked_at=None if payload.granted else now,
        )
        db.add(record)
    else:
        record.granted = payload.granted
        record.purpose = payload.purpose
        record.revoked_at = None if payload.granted else now
    db.commit()
    return {"scope": record.consent_scope, "granted": record.granted}


@router.get("/me/devices")
def list_my_devices(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    devices = db.query(DeviceRegistration).filter(DeviceRegistration.user_id == current_user.id).all()
    return {
        "devices": [
            {"device_id": d.device_id, "platform": d.platform, "device_name": d.device_name, "trusted": d.trusted}
            for d in devices
        ]
    }
