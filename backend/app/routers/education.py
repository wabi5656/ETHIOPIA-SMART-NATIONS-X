import hashlib
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..adapters.nsid_adapter import get_nsid_adapter
from ..core.database import (
    AcademicRecord,
    AuditLog,
    EducationCredential,
    IdentityReference,
    Institution,
    StudentProfile,
    User,
    get_db,
)
from ..core.security import get_current_user, hash_identity_ref
from ..services.passport_service import RECOGNITION_NOTICE, build_w3c_verifiable_credential

router = APIRouter(prefix="/education", tags=["UEMS X & NSID"])


def _student_integrity_hash(student_uuid: str, full_name: str, current_level: str) -> str:
    payload = f"{student_uuid}|{full_name.strip().lower()}|{current_level.strip().lower()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _log_audit(
    db: Session,
    actor_user_id: str | None,
    action: str,
    resource_id: str | None,
    outcome: str = "success",
    metadata_json: dict | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user_id,
            action=action,
            resource_type="student_profile",
            resource_id=resource_id,
            outcome=outcome,
            metadata_json=metadata_json or {},
        )
    )


class CreateStudentPayload(BaseModel):
    full_name: str = Field(min_length=2, max_length=200)
    current_level: str = "secondary"
    has_national_id: bool = False
    institution_code: str | None = None
    duplicate_reference: str | None = None


class ArchiveReasonPayload(BaseModel):
    reason: str = Field(min_length=5, max_length=300)


class CreateAcademicRecordPayload(BaseModel):
    student_uuid: str
    education_level: str
    program_name: str
    academic_year: str
    term_or_semester: str | None = "Annual"
    grade_or_gpa: str | None = None
    credits: float = 0.0
    completion_status: str = "completed"


@router.get("/nsid/adapter-status")
def nsid_adapter_status(current_user: User = Depends(get_current_user)):
    return get_nsid_adapter().get_status()


@router.get("/institutions")
def list_institutions(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(Institution).all()
    return {
        "institutions": [
            {
                "id": inst.id,
                "institution_code": inst.institution_code,
                "name": inst.name,
                "education_level": inst.education_level,
                "country": inst.country,
                "region": inst.region,
            }
            for inst in rows
        ]
    }


@router.post("/students", status_code=status.HTTP_201_CREATED)
def create_student_profile(
    payload: CreateStudentPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    adapter = get_nsid_adapter()
    ids = adapter.generate_student_identifiers(payload.full_name, payload.has_national_id)
    guard_key = (
        hash_identity_ref(payload.duplicate_reference)
        if payload.duplicate_reference
        else ids["duplicate_guard_key"]
    )
    if db.query(StudentProfile).filter(StudentProfile.duplicate_guard_key == guard_key).first():
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate student profile prevented by NSID identity guard.",
        )

    inst = None
    if payload.institution_code:
        inst = db.query(Institution).filter(Institution.institution_code == payload.institution_code).first()

    identity_ref = db.query(IdentityReference).filter(IdentityReference.user_id == current_user.id).first()
    already_linked_login = (
        db.query(StudentProfile).filter(StudentProfile.user_id == current_user.id).first() is not None
    )
    clean_name = payload.full_name.strip()
    integrity_hash = _student_integrity_hash(ids["student_uuid"], clean_name, payload.current_level)

    student = StudentProfile(
        user_id=None if already_linked_login else current_user.id,
        created_by_user_id=current_user.id,
        identity_reference_id=identity_ref.id if identity_ref else None,
        student_uuid=ids["student_uuid"],
        temporary_edu_id=ids["temporary_edu_id"],
        full_name=clean_name,
        primary_institution_id=inst.id if inst else None,
        current_level=payload.current_level,
        nsid_adapter_status="DEMO_LINKED",
        duplicate_guard_key=guard_key,
        integrity_hash=integrity_hash,
        is_archived=False,
    )
    db.add(student)
    db.flush()

    cred_code = f"ESNX-VC-{student.student_uuid[-8:].upper()}"
    cred = EducationCredential(
        student_profile_id=student.id,
        institution_id=inst.id if inst else None,
        credential_code=cred_code,
        credential_type="transcript",
        title=f"Global Education Passport — {student.full_name}",
        recognition_notice=RECOGNITION_NOTICE,
    )
    cred.w3c_vc_json = build_w3c_verifiable_credential(student, cred)
    cred.public_summary = {
        "credential_code": cred_code,
        "credential_type": "transcript",
        "title": cred.title,
        "student_uuid": student.student_uuid,
        "recognition_notice": RECOGNITION_NOTICE,
    }
    db.add(cred)
    _log_audit(
        db,
        current_user.id,
        "student.registered_permanently",
        student.student_uuid,
        "success",
        {"integrity_hash": integrity_hash, "created_by_user_id": current_user.id},
    )
    db.commit()

    return {
        "student_uuid": student.student_uuid,
        "temporary_edu_id": student.temporary_edu_id,
        "full_name": student.full_name,
        "current_level": student.current_level,
        "nsid_adapter_status": student.nsid_adapter_status,
        "created_by_user_id": student.created_by_user_id,
        "integrity_hash": student.integrity_hash,
        "is_archived": student.is_archived,
        "initial_credential_code": cred_code,
    }


@router.get("/students")
def list_students(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if current_user.primary_role in {"national_admin", "regional_admin", "director", "registrar", "teacher"}:
        rows = db.query(StudentProfile).all()
    else:
        rows = (
            db.query(StudentProfile)
            .filter(
                or_(
                    StudentProfile.user_id == current_user.id,
                    StudentProfile.created_by_user_id == current_user.id,
                )
            )
            .all()
        )
    return {
        "students": [
            {
                "student_uuid": s.student_uuid,
                "temporary_edu_id": s.temporary_edu_id,
                "full_name": s.full_name,
                "current_level": s.current_level,
                "nsid_adapter_status": s.nsid_adapter_status,
                "created_by_user_id": s.created_by_user_id,
                "integrity_hash": s.integrity_hash,
                "is_archived": bool(s.is_archived),
            }
            for s in rows
        ]
    }


@router.delete("/students/{student_uuid}")
def protected_delete_student(
    student_uuid: str,
    reason: str = "Archived via protected delete endpoint",
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(StudentProfile).filter(StudentProfile.student_uuid == student_uuid).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found")

    if current_user.primary_role != "national_admin":
        _log_audit(
            db,
            current_user.id,
            "student.unauthorized_delete_blocked",
            student.student_uuid,
            "blocked",
            {"actor_role": current_user.primary_role, "reason": reason},
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="ACCESS DENIED: Only a verified Global Super Admin can authorize student deletion. Attempt logged.",
        )

    # Permanent student protection: soft-archive instead of hard-deleting
    student.is_archived = True
    student.archived_at = datetime.now(timezone.utc)
    student.archive_reason = reason[:300]
    _log_audit(
        db,
        current_user.id,
        "student.soft_archived",
        student.student_uuid,
        "success",
        {"reason": student.archive_reason, "permanently_deleted": False},
    )
    db.commit()
    return {
        "archived": True,
        "permanently_deleted": False,
        "student_uuid": student.student_uuid,
        "archive_reason": student.archive_reason,
    }


@router.post("/students/{student_uuid}/restore")
def restore_student(
    student_uuid: str,
    payload: ArchiveReasonPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.primary_role != "national_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Global Super Admin can restore archived student records.",
        )
    student = db.query(StudentProfile).filter(StudentProfile.student_uuid == student_uuid).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found")

    student.is_archived = False
    student.archived_at = None
    student.archive_reason = None
    _log_audit(
        db,
        current_user.id,
        "student.restored",
        student.student_uuid,
        "success",
        {"reason": payload.reason},
    )
    db.commit()
    return {"restored": True, "student_uuid": student.student_uuid}


@router.post("/records", status_code=status.HTTP_201_CREATED)
def add_academic_record(
    payload: CreateAcademicRecordPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    student = db.query(StudentProfile).filter(StudentProfile.student_uuid == payload.student_uuid).first()
    if not student:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student profile not found")

    rec = AcademicRecord(
        student_profile_id=student.id,
        education_level=payload.education_level,
        program_name=payload.program_name,
        academic_year=payload.academic_year,
        term_or_semester=payload.term_or_semester,
        grade_or_gpa=payload.grade_or_gpa,
        credits=payload.credits,
        completion_status=payload.completion_status,
    )
    db.add(rec)
    db.commit()
    return {"id": rec.id, "student_uuid": student.student_uuid, "program_name": rec.program_name}
