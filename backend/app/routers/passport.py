from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..core.database import (
    AcademicRecord,
    CredentialVerification,
    EducationCredential,
    StudentProfile,
    User,
    get_db,
)
from ..core.security import get_current_user
from ..services.passport_service import (
    RECOGNITION_NOTICE,
    build_global_passport,
    build_w3c_verifiable_credential,
)

router = APIRouter(prefix="/passport", tags=["Global Education Passport"])


@router.get("/verify/{credential_code}")
def verify_qr_credential(credential_code: str, db: Session = Depends(get_db)):
    cred = (
        db.query(EducationCredential)
        .filter(EducationCredential.credential_code == credential_code)
        .first()
    )
    if not cred:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Credential code not found")

    db.add(
        CredentialVerification(
            credential_id=cred.id,
            verification_code=credential_code,
            verified_valid=not cred.revoked,
            qr_contains_pii=False,
        )
    )
    db.commit()
    return {
        "valid": not cred.revoked,
        "credential_code": cred.credential_code,
        "credential_type": cred.credential_type,
        "title": cred.title,
        "issued_at": cred.issued_at.isoformat() if cred.issued_at else None,
        "qr_contains_pii": False,
        "recognition_notice": cred.recognition_notice or RECOGNITION_NOTICE,
    }


@router.get("/{student_uuid}")
def get_student_passport(
    student_uuid: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(StudentProfile).filter(StudentProfile.student_uuid == student_uuid).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student passport not found")
    if student.user_id and student.user_id != current_user.id and current_user.primary_role not in {
        "national_admin",
        "registrar",
        "director",
    }:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view this student passport")

    records = db.query(AcademicRecord).filter(AcademicRecord.student_profile_id == student.id).all()
    creds = db.query(EducationCredential).filter(EducationCredential.student_profile_id == student.id).all()
    return build_global_passport(student, records, creds)


@router.get("/{student_uuid}/export")
def export_w3c_passport(
    student_uuid: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(StudentProfile).filter(StudentProfile.student_uuid == student_uuid).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student passport not found")
    cred = db.query(EducationCredential).filter(EducationCredential.student_profile_id == student.id).first()
    if not cred:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No verifiable credential issued yet")
    return build_w3c_verifiable_credential(student, cred)
