import uuid
from ..core.security import hash_identity_ref


class NsidAdapterInterface:
    def get_status(self) -> dict:
        raise NotImplementedError

    def generate_student_identifiers(self, full_name: str, has_national_id: bool) -> dict:
        raise NotImplementedError


class NsidDemoTestAdapter(NsidAdapterInterface):
    """
    Connects ESN-X to UEMS X / National Student Identity (NSID).
    Strictly separates National Identity references from Student UUID & Temporary Education IDs.
    """

    def get_status(self) -> dict:
        return {
            "provider": "UEMS X / National Student Identity (NSID)",
            "adapter_mode": "demo_test_adapter",
            "simulated": True,
            "badge": "DEMO STUDENT & INSTITUTION ADAPTER",
            "duplicate_prevention_enabled": True,
            "supports_temporary_edu_id": True,
        }

    def generate_student_identifiers(self, full_name: str, has_national_id: bool) -> dict:
        student_uuid = f"STU-{uuid.uuid4()}"
        temporary_edu_id = None if has_national_id else f"TMP-ET-{uuid.uuid4().hex[:10].upper()}"
        return {
            "student_uuid": student_uuid,
            "temporary_edu_id": temporary_edu_id,
            "duplicate_guard_key": hash_identity_ref(f"{full_name.strip().lower()}"),
        }


def get_nsid_adapter() -> NsidAdapterInterface:
    return NsidDemoTestAdapter()
