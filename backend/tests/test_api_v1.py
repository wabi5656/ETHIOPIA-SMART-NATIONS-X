import os
import tempfile

# Isolate test SQLite database before importing app modules
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402
from app.core.database import SessionLocal, User, init_db  # noqa: E402
from app.core.security import hash_password  # noqa: E402

init_db()
client = TestClient(app)


def test_unified_esnx_backend_flow():
    # 1. Raw National ID blocked as username
    bad_reg = client.post(
        "/api/v1/auth/register",
        json={
            "username": "FIN-1234567890",
            "password": "StrongPassword!123",
            "full_name": "Test Citizen",
        },
    )
    assert bad_reg.status_code == 400

    # 2. Valid Registration
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "username": "abdi_oromo",
            "password": "StrongPassword!123",
            "full_name": "Abdi Tadesse",
            "primary_role": "student",
        },
    )
    assert reg.status_code == 201
    token_a = reg.json()["access_token"]
    refresh_a = reg.json()["refresh_token"]
    user_a_id = reg.json()["user"]["id"]

    # 3. Invalid Password Rejected
    bad_login = client.post(
        "/api/v1/auth/login",
        json={"username": "abdi_oromo", "password": "WrongPassword!"},
    )
    assert bad_login.status_code == 401

    # 4. Refresh Rotation
    refreshed = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_a})
    assert refreshed.status_code == 200
    assert refreshed.json()["refresh_token"] != refresh_a
    # Refresh rotation invalidates the old access session; use the new access token.
    token_a = refreshed.json()["access_token"]

    # Reusing rotated refresh token fails
    reused = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_a})
    assert reused.status_code == 401

    headers_a = {"Authorization": f"Bearer {token_a}"}

    # 5. Unauthorized access fails
    assert client.get("/api/v1/users/me").status_code == 401

    # 6. Fayda Demo Test Verification
    fayda = client.post(
        "/api/v1/identity/fayda/demo-verify",
        headers=headers_a,
        json={"fayda_reference": "FAYDA-DEMO-99887766"},
    )
    assert fayda.status_code == 200
    assert fayda.json()["status"] == "TEST VERIFIED"
    assert fayda.json()["simulated"] is True

    # 7. Create Student Profile & Prevent Duplicate
    stu = client.post(
        "/api/v1/education/students",
        headers=headers_a,
        json={
            "full_name": "Abdi Tadesse",
            "current_level": "university",
            "has_national_id": False,
            "duplicate_reference": "abdi-unique-key-1",
        },
    )
    assert stu.status_code == 201
    stu_uuid = stu.json()["student_uuid"]
    cred_code = stu.json()["initial_credential_code"]
    assert stu.json()["temporary_edu_id"].startswith("TMP-ET-")

    dup_stu = client.post(
        "/api/v1/education/students",
        headers=headers_a,
        json={
            "full_name": "Abdi Tadesse",
            "duplicate_reference": "abdi-unique-key-1",
        },
    )
    assert dup_stu.status_code == 409

    # 8. Passport & Non-PII QR Verify
    passport = client.get(f"/api/v1/passport/{stu_uuid}", headers=headers_a)
    assert passport.status_code == 200
    assert "Receiving institutions determine international recognition" in passport.json()["recognition_notice"]

    verify = client.get(f"/api/v1/passport/verify/{cred_code}")
    assert verify.status_code == 200
    assert verify.json()["valid"] is True
    assert verify.json()["qr_contains_pii"] is False

    # 9. Second User + Messaging + Call Session
    reg_b = client.post(
        "/api/v1/auth/register",
        json={"username": "chaltu_b", "password": "StrongPassword!123", "full_name": "Chaltu Bekele"},
    )
    user_b_id = reg_b.json()["user"]["id"]

    msg = client.post(
        "/api/v1/communication/messages",
        headers=headers_a,
        json={"recipient_user_id": user_b_id, "body": "Akkam jirtu!", "client_temp_id": "offline-1"},
    )
    assert msg.status_code == 201
    assert msg.json()["delivery_status"] == "delivered"

    call = client.post(
        "/api/v1/communication/calls",
        headers=headers_a,
        json={"callee_user_id": user_b_id, "call_mode": "audio"},
    )
    assert call.status_code == 201
    assert call.json()["offline_calling_supported"] is False

    # 10. Owner / Admin Privacy Restriction
    db = SessionLocal()
    admin_user = User(
        username="platform_admin",
        password_hash=hash_password("AdminSecret!123"),
        primary_role="national_admin",
        preferred_language="om",
    )
    db.add(admin_user)
    db.commit()
    db.close()

    admin_login = client.post(
        "/api/v1/auth/login",
        json={"username": "platform_admin", "password": "AdminSecret!123"},
    )
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}
    assert client.get("/api/v1/admin/overview", headers=admin_headers).status_code == 200
    assert client.get("/api/v1/admin/private-messages", headers=admin_headers).status_code == 403
    assert client.get("/api/v1/admin/private-calls", headers=admin_headers).status_code == 403

    # 11. Second student created by same user remains visible via created_by_user_id
    stu2 = client.post(
        "/api/v1/education/students",
        headers=headers_a,
        json={
            "full_name": "Bontu Gemechu",
            "current_level": "secondary",
            "has_national_id": False,
            "duplicate_reference": "bontu-unique-key-2",
        },
    )
    assert stu2.status_code == 201
    assert stu2.json()["created_by_user_id"] == user_a_id
    listed_a = client.get("/api/v1/education/students", headers=headers_a)
    assert listed_a.status_code == 200
    uuids_a = {s["student_uuid"] for s in listed_a.json()["students"]}
    assert stu_uuid in uuids_a and stu2.json()["student_uuid"] in uuids_a

    # 12. Logout closes authentication only; student records remain persisted
    logout = client.post("/api/v1/auth/logout", headers=headers_a)
    assert logout.status_code == 200
    login_again = client.post(
        "/api/v1/auth/login",
        json={"username": "abdi_oromo", "password": "StrongPassword!123"},
    )
    assert login_again.status_code == 200
    headers_a = {"Authorization": f"Bearer {login_again.json()['access_token']}"}
    persisted_students = client.get("/api/v1/education/students", headers=headers_a)
    assert persisted_students.status_code == 200
    assert len(persisted_students.json()["students"]) == 2

    # 13. Unauthorized deletion blocked (403); national_admin soft-archives & restores
    assert client.delete(f"/api/v1/education/students/{stu_uuid}", headers=headers_a).status_code == 403
    archived = client.delete(f"/api/v1/education/students/{stu_uuid}", headers=admin_headers)
    assert archived.status_code == 200
    assert archived.json()["archived"] is True
    assert archived.json()["permanently_deleted"] is False
    restored = client.post(
        f"/api/v1/education/students/{stu_uuid}/restore",
        headers=admin_headers,
        json={"reason": "Restored after verification"},
    )
    assert restored.status_code == 200
    assert restored.json()["restored"] is True
