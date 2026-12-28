from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..core.database import AuditLog, CallSession, Institution, Message, StudentProfile, User, get_db
from ..core.security import ADMIN_ROLES, enforce_owner_privacy_boundary, require_roles

router = APIRouter(prefix="/admin", tags=["Platform Administration"])


@router.get("/overview")
def admin_system_overview(
    current_admin: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    return {
        "managed_by_role": current_admin.primary_role,
        "privacy_policy": "Owner/Admin sees health metrics, module flags, costs, and account statuses ONLY — never private messages or raw identity records.",
        "metrics": {
            "total_users": db.query(User).count(),
            "total_students": db.query(StudentProfile).count(),
            "total_institutions": db.query(Institution).count(),
            "aggregate_messages_count": db.query(Message).count(),
            "aggregate_call_sessions_count": db.query(CallSession).count(),
        },
    }


@router.get("/audit-logs")
def admin_audit_logs(
    current_admin: User = Depends(require_roles(ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    logs = db.query(AuditLog).order_by(AuditLog.created_at.desc()).limit(50).all()
    return {
        "logs": [
            {
                "id": log.id,
                "action": log.action,
                "resource_type": log.resource_type,
                "outcome": log.outcome,
                "created_at": log.created_at.isoformat() if log.created_at else None,
            }
            for log in logs
        ]
    }


@router.get("/private-messages")
def admin_cannot_read_private_messages(current_admin: User = Depends(require_roles(ADMIN_ROLES))):
    enforce_owner_privacy_boundary("messages")


@router.get("/private-calls")
def admin_cannot_read_private_calls(current_admin: User = Depends(require_roles(ADMIN_ROLES))):
    enforce_owner_privacy_boundary("calls")
