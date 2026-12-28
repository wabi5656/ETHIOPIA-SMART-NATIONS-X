from fastapi import APIRouter

from ..adapters.fayda_adapter import get_fayda_adapter
from ..adapters.nsid_adapter import get_nsid_adapter
from ..core.config import get_settings

router = APIRouter(prefix="/health", tags=["Health"])


@router.get("")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "founder": settings.FOUNDER_NAME,
        "tagline": settings.TAGLINE,
        "adapters": {
            "fayda": get_fayda_adapter().get_status(),
            "nsid": get_nsid_adapter().get_status(),
        },
        "student_protection": {
            "enabled": settings.ENABLE_STUDENT_PROTECTION,
            "soft_delete": settings.ENABLE_SOFT_DELETE,
            "audit_log": settings.ENABLE_AUDIT_LOG,
            "automatic_backup": settings.ENABLE_AUTOMATIC_BACKUP,
            "require_admin_approval": settings.REQUIRE_ADMIN_APPROVAL,
            "require_mfa_for_deletion": settings.REQUIRE_MFA_FOR_DELETION,
        },
        "postgres_schema_tables": 20,
    }
