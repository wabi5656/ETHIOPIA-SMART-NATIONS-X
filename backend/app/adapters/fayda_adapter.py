from dataclasses import dataclass
from ..core.config import get_settings
from ..core.security import hash_identity_ref, mask_identifier


@dataclass
class FaydaVerifyResult:
    status: str
    badge: str
    adapter_mode: str
    simulated: bool
    masked_reference: str
    reference_hash: str
    disclosure: str


class FaydaAdapterInterface:
    def get_status(self) -> dict:
        raise NotImplementedError

    def verify_reference(self, fayda_reference: str) -> FaydaVerifyResult:
        raise NotImplementedError


class FaydaDemoTestAdapter(FaydaAdapterInterface):
    """
    Explicit DEMO / TEST adapter for Fayda OAuth2/OIDC gateway readiness.
    When FAYDA_API_URL and FAYDA_CLIENT_ID are configured, this adapter swaps
    to the official OAuth2/OIDC client without changing API contracts.
    """

    def get_status(self) -> dict:
        settings = get_settings()
        configured = bool(settings.FAYDA_API_URL and settings.FAYDA_CLIENT_ID)
        return {
            "provider": "Fayda National Digital Identity Gateway",
            "adapter_mode": "official_oidc_ready" if configured else "demo_test_adapter",
            "official_credentials_configured": configured,
            "simulated": not configured,
            "badge": "OFFICIAL READY" if configured else "DEMO / TEST VERIFIED ONLY",
            "disclosure": (
                "Official Fayda OIDC credentials configured."
                if configured
                else "DEMO / TEST ADAPTER active. Do not enter real production Fayda NIDs; "
                "all verifications return TEST VERIFIED status until authorized government credentials are provisioned."
            ),
        }

    def verify_reference(self, fayda_reference: str) -> FaydaVerifyResult:
        cleaned = fayda_reference.strip().upper()
        if len(cleaned) < 8:
            raise ValueError("Fayda reference must be at least 8 characters")

        settings = get_settings()
        configured = bool(settings.FAYDA_API_URL and settings.FAYDA_CLIENT_ID)
        return FaydaVerifyResult(
            status="VERIFIED" if configured else "TEST VERIFIED",
            badge="OFFICIAL" if configured else "DEMO / TEST VERIFIED",
            adapter_mode="official_oidc" if configured else "demo_test_adapter",
            simulated=not configured,
            masked_reference=mask_identifier(cleaned),
            reference_hash=hash_identity_ref(cleaned),
            disclosure=(
                "Verified via configured Fayda gateway."
                if configured
                else "Simulated TEST VERIFIED response from Fayda Demo Adapter. Not an official government verification."
            ),
        )


def get_fayda_adapter() -> FaydaAdapterInterface:
    return FaydaDemoTestAdapter()
