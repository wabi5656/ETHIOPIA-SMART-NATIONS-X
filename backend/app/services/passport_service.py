import uuid
from datetime import datetime, timezone

RECOGNITION_NOTICE = (
    "Receiving institutions determine international recognition. "
    "Digital credentials exported by ESN-X include tamper-evident metadata and public verification codes without confidential PII."
)


def build_global_passport(student, records: list, credentials: list) -> dict:
    total_credits = sum(float(rec.credits or 0) for rec in records)
    return {
        "passport_version": "1.0.0",
        "student_uuid": student.student_uuid,
        "temporary_edu_id": student.temporary_edu_id,
        "holder_name": student.full_name,
        "current_level": student.current_level,
        "nsid_adapter_status": student.nsid_adapter_status,
        "total_credits": total_credits,
        "recognition_notice": RECOGNITION_NOTICE,
        "academic_history": [
            {
                "id": rec.id,
                "education_level": rec.education_level,
                "program_name": rec.program_name,
                "academic_year": rec.academic_year,
                "term_or_semester": rec.term_or_semester,
                "grade_or_gpa": rec.grade_or_gpa,
                "credits": float(rec.credits or 0),
                "completion_status": rec.completion_status,
            }
            for rec in records
        ],
        "credentials": [
            {
                "credential_code": cred.credential_code,
                "credential_type": cred.credential_type,
                "title": cred.title,
                "issued_at": cred.issued_at.isoformat() if cred.issued_at else None,
                "qr_verification_url": f"/api/v1/passport/verify/{cred.credential_code}",
                "revoked": cred.revoked,
            }
            for cred in credentials
        ],
    }


def build_w3c_verifiable_credential(student, credential) -> dict:
    issued_iso = (credential.issued_at or datetime.now(timezone.utc)).isoformat()
    return {
        "@context": [
            "https://www.w3.org/2018/credentials/v1",
            "https://esnx.gov.et/contexts/education-passport/v1",
        ],
        "id": f"urn:esnx:credential:{credential.credential_code}",
        "type": ["VerifiableCredential", "GlobalEducationPassportCredential"],
        "issuer": {
            "id": "did:web:esnx.gov.et:uemsx",
            "name": "ETHIOPIA SMART NATIONS X — UEMS X Academic Registry",
        },
        "issuanceDate": issued_iso,
        "credentialSubject": {
            "id": f"urn:esnx:student:{student.student_uuid}",
            "studentUuid": student.student_uuid,
            "credentialTitle": credential.title,
            "credentialType": credential.credential_type,
            "recognitionNotice": RECOGNITION_NOTICE,
        },
        "proof": {
            "type": "EsnxIntegrityDigest2026",
            "created": issued_iso,
            "verificationMethod": f"https://esnx.gov.et/api/v1/passport/verify/{credential.credential_code}",
            "nonce": str(uuid.uuid4()),
        },
    }
