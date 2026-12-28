import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..adapters.fayda_adapter import get_fayda_adapter
from ..core.database import IdentityReference, IdentityVerificationLog, User, get_db
from ..core.security import get_current_user

router = APIRouter(prefix="/identity", tags=["National Digital Identity"])


class FaydaVerifyPayload(BaseModel):
    fayda_reference: str = Field(min_length=8, max_length=64)


@router.get("/fayda/adapter-status")
def fayda_adapter_status(current_user: User = Depends(get_current_user)):
    return get_fayda_adapter().get_status()


@router.post("/fayda/demo-verify")
def fayda_demo_verify(
    payload: FaydaVerifyPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    adapter = get_fayda_adapter()
    try:
        result = adapter.verify_reference(payload.fayda_reference)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    existing_other = (
        db.query(IdentityReference)
        .filter(IdentityReference.fayda_ref_hash == result.reference_hash, IdentityReference.user_id != current_user.id)
        .first()
    )
    if existing_other:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Identity reference already linked to another account")

    ref = db.query(IdentityReference).filter(IdentityReference.user_id == current_user.id).first()
    if not ref:
        ref = IdentityReference(user_id=current_user.id)
        db.add(ref)

    ref.identity_mode = "fayda_demo" if result.simulated else "fayda_verified"
    ref.fayda_ref_hash = result.reference_hash
    ref.fayda_masked_ref = result.masked_reference
    ref.verification_status = result.status
    ref.adapter_mode = result.adapter_mode
    ref.verified_at = datetime.now(timezone.utc)
    db.flush()

    db.add(
        IdentityVerificationLog(
            identity_reference_id=ref.id,
            user_id=current_user.id,
            adapter_name="FaydaDemoTestAdapter",
            simulated=result.simulated,
            outcome=result.status,
            masked_reference=result.masked_reference,
            details={"badge": result.badge},
        )
    )
    db.commit()

    return {
        "status": result.status,
        "badge": result.badge,
        "simulated": result.simulated,
        "adapter_mode": result.adapter_mode,
        "masked_reference": result.masked_reference,
        "disclosure": result.disclosure,
    }


@router.post("/temporary-id")
def issue_temporary_education_id(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ref = db.query(IdentityReference).filter(IdentityReference.user_id == current_user.id).first()
    if not ref:
        ref = IdentityReference(user_id=current_user.id)
        db.add(ref)
    if not ref.temporary_edu_id:
        ref.temporary_edu_id = f"TMP-ESN-{uuid.uuid4().hex[:8].upper()}"
    db.commit()
    return {
        "temporary_edu_id": ref.temporary_edu_id,
        "identity_mode": ref.identity_mode,
        "verification_status": ref.verification_status,
    }


@router.get("/status")
def get_my_identity_status(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    ref = db.query(IdentityReference).filter(IdentityReference.user_id == current_user.id).first()
    return {
        "adapter": get_fayda_adapter().get_status(),
        "identity_reference": {
            "identity_mode": ref.identity_mode if ref else "temporary_edu_id",
            "fayda_masked_ref": ref.fayda_masked_ref if ref else None,
            "temporary_edu_id": ref.temporary_edu_id if ref else None,
            "verification_status": ref.verification_status if ref else "PENDING",
        },
    }
