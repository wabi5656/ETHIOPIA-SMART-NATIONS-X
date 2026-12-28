from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..core.database import CallSession, Message, User, UserProfile, get_db
from ..core.security import get_current_user

router = APIRouter(prefix="/communication", tags=["Ethiopia Smart Call X"])


class SendMessagePayload(BaseModel):
    recipient_user_id: str
    body: str = Field(min_length=1, max_length=4000)
    client_temp_id: str | None = None


class StartCallPayload(BaseModel):
    callee_user_id: str
    call_mode: str = "audio"
    recording_consent_caller: bool = False


@router.get("/contacts")
def list_contacts(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    users = db.query(User).filter(User.id != current_user.id, User.status == "active").all()
    profiles = {p.user_id: p.full_name for p in db.query(UserProfile).all()}
    return {
        "contacts": [
            {
                "id": u.id,
                "username": u.username,
                "full_name": profiles.get(u.id, u.username),
                "role": u.primary_role,
            }
            for u in users
        ]
    }


@router.get("/messages")
def list_my_messages(
    peer_user_id: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """
    Strictly scoped to messages where current_user is sender or recipient.
    Platform admins do NOT get cross-user read access.
    """
    query = db.query(Message).filter(
        or_(
            Message.sender_user_id == current_user.id,
            Message.recipient_user_id == current_user.id,
        )
    )
    if peer_user_id:
        query = query.filter(
            or_(
                (Message.sender_user_id == current_user.id) & (Message.recipient_user_id == peer_user_id),
                (Message.sender_user_id == peer_user_id) & (Message.recipient_user_id == current_user.id),
            )
        )
    rows = query.order_by(Message.created_at.asc()).all()
    return {
        "messages": [
            {
                "id": m.id,
                "sender_user_id": m.sender_user_id,
                "recipient_user_id": m.recipient_user_id,
                "client_temp_id": m.client_temp_id,
                "body": m.ciphertext_or_body,
                "delivery_status": m.delivery_status,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in rows
        ]
    }


@router.post("/messages", status_code=status.HTTP_201_CREATED)
def send_private_message(
    payload: SendMessagePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    recipient = db.query(User).filter(User.id == payload.recipient_user_id, User.status == "active").first()
    if not recipient:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recipient account not found")

    now = datetime.now(timezone.utc)
    msg = Message(
        sender_user_id=current_user.id,
        recipient_user_id=recipient.id,
        client_temp_id=payload.client_temp_id,
        ciphertext_or_body=payload.body.strip(),
        delivery_status="delivered",
        delivered_at=now,
    )
    db.add(msg)
    db.commit()
    return {
        "id": msg.id,
        "client_temp_id": msg.client_temp_id,
        "delivery_status": msg.delivery_status,
        "delivered_at": now.isoformat(),
    }


@router.post("/calls", status_code=status.HTTP_201_CREATED)
def start_webrtc_call(
    payload: StartCallPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    callee = db.query(User).filter(User.id == payload.callee_user_id, User.status == "active").first()
    if not callee:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Callee account not found")

    session = CallSession(
        caller_user_id=current_user.id,
        callee_user_id=callee.id,
        call_mode=payload.call_mode if payload.call_mode in {"audio", "video", "audio_low_bandwidth"} else "audio",
        transport_type="webrtc_app_to_app",
        status="ringing",
        recording_consent_caller=payload.recording_consent_caller,
    )
    db.add(session)
    db.commit()
    return {
        "id": session.id,
        "caller_user_id": session.caller_user_id,
        "callee_user_id": session.callee_user_id,
        "call_mode": session.call_mode,
        "transport_type": session.transport_type,
        "status": session.status,
        "offline_calling_supported": False,
        "pstn_disclosure": "Ordinary SIM/PSTN calling awaits a licensed Telecom SIP Gateway.",
    }
