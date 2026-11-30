"""Single API surface for the 1inch Reward portal.

Every endpoint is a POST under /api/v1/portal/ so that the session token can be
carried uniformly. Role checks always happen here, never in the browser.
"""

import logging
from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from core.database import get_db
from models.chat_threads import Chat_threads
from services import portal

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/portal", tags=["portal"])


# --------------------------------------------------------------------------- #
# request models
# --------------------------------------------------------------------------- #
class TrackRequest(BaseModel):
    token: Optional[str] = None
    path: Optional[str] = "/"


class AccessRequest(BaseModel):
    username: str
    password: str
    country: Optional[str] = ""


class TokenRequest(BaseModel):
    token: str


class RegionRequest(BaseModel):
    token: str
    country: str


class MetricRequest(BaseModel):
    token: Optional[str] = None
    metric: str
    value: float
    path: Optional[str] = "/"
    device: Optional[str] = ""


class WithdrawRequest(BaseModel):
    token: str
    method_id: int
    amount: float
    destination: str


class TransactionRequest(BaseModel):
    token: str
    transaction_id: int


class ChatSendRequest(BaseModel):
    token: str
    body: Optional[str] = ""
    image_key: Optional[str] = ""
    thread_id: Optional[int] = None


class ChatPollRequest(BaseModel):
    token: str
    thread_id: Optional[int] = None
    after_id: Optional[int] = 0


class PushRegisterRequest(BaseModel):
    token: str
    endpoint: str
    p256dh: str
    auth: str


class BalanceRequest(BaseModel):
    token: str
    account_id: int
    mode: str
    amount: float
    note: Optional[str] = ""


class WithdrawalUpdateRequest(BaseModel):
    token: str
    transaction_id: int
    status: str
    support_message: Optional[str] = ""


class MethodRequest(BaseModel):
    token: str
    id: Optional[int] = None
    name: str
    kind: Optional[str] = "custom"
    field_label: Optional[str] = "Account details"
    field_hint: Optional[str] = ""
    address_label: Optional[str] = ""
    address_value: Optional[str] = ""
    instructions: Optional[str] = ""
    icon_key: Optional[str] = ""
    deposit_enabled: Optional[bool] = True
    withdraw_enabled: Optional[bool] = True
    enabled: Optional[bool] = True
    sort_order: Optional[int] = 0


class MethodDeleteRequest(BaseModel):
    token: str
    method_id: int


class BroadcastRequest(BaseModel):
    token: str
    title: str
    body: str


class AccountStatusRequest(BaseModel):
    token: str
    account_id: int
    status: str


class ThreadRequest(BaseModel):
    token: str
    thread_id: int
    after_id: Optional[int] = 0


class ThreadReplyRequest(BaseModel):
    token: str
    thread_id: int
    body: Optional[str] = ""
    image_key: Optional[str] = ""


class ThreadCloseRequest(BaseModel):
    token: str
    thread_id: int
    reopen: Optional[bool] = False


class FeeRequest(BaseModel):
    token: str
    amount: float
    message: str


class PasswordRequest(BaseModel):
    token: str
    current_password: str
    new_password: str


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def _request_context(request: Request) -> Dict[str, str]:
    headers = {k.lower(): v for k, v in request.headers.items()}
    fallback = request.client.host if request.client else None
    return {
        "ip": portal.client_ip(headers, fallback),
        "user_agent": headers.get("user-agent", "")[:400],
    }


def _fail(exc: portal.PortalError) -> HTTPException:
    return HTTPException(status_code=exc.status_code, detail=exc.message)


# --------------------------------------------------------------------------- #
# public endpoints
# --------------------------------------------------------------------------- #
@router.post("/bootstrap")
async def bootstrap(db: AsyncSession = Depends(get_db)):
    """Everything the sign-in screen needs before anyone is authenticated."""
    try:
        public, _ = await portal.ensure_vapid_keys(db)
        return {
            "brand": portal.BRAND_NAME,
            "countries": portal.country_catalogue(),
            "support_fee": await portal.support_fee(db),
            "vapid_public_key": public or "",
        }
    except Exception as exc:
        logger.error("bootstrap failed: %s", exc)
        return {
            "brand": portal.BRAND_NAME,
            "countries": portal.country_catalogue(),
            "support_fee": {"amount": 1.0, "message": portal.DEFAULT_FEE_MESSAGE},
            "vapid_public_key": "",
        }


@router.post("/track")
async def track(data: TrackRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Log every app load by IP so the support console sees traffic instantly."""
    ctx = _request_context(request)
    try:
        account = await portal.resolve_token(db, data.token)
        visitor = await portal.record_visit(
            db,
            ip=ctx["ip"],
            user_agent=ctx["user_agent"],
            path=data.path or "/",
            event="visit",
            account=account,
        )
        public_key, _ = await portal.ensure_vapid_keys(db)
        return {"visitor": visitor, "vapid_public_key": public_key or ""}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("track failed: %s", exc)
        return {"visitor": None, "vapid_public_key": ""}


@router.post("/access")
async def access(data: AccessRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Shared entry point for members and support staff."""
    ctx = _request_context(request)
    try:
        return await portal.access_account(
            db,
            username=data.username,
            password=data.password,
            ip=ctx["ip"],
            user_agent=ctx["user_agent"],
            country=data.country or "",
        )
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("access failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not open your account. Please try again.")


@router.post("/session")
async def session(data: TokenRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Resume a session and return the role-appropriate bootstrap payload."""
    ctx = _request_context(request)
    try:
        account = await portal.require_account(db, data.token)
        await portal.touch_account(db, account, ctx["ip"], ctx["user_agent"])
        if account.role == "admin":
            return {
                "account": portal.serialize_account(account, include_private=True),
                "unread_notifications": await portal.unread_count(db, "admin", None),
                "support_fee": await portal.support_fee(db),
            }
        return {
            "account": portal.serialize_account(account),
            "unread_notifications": await portal.unread_count(db, "user", account.id),
            "support_fee": await portal.support_fee(db),
        }
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("session failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not restore your session.")


@router.post("/vapid_key")
async def vapid_key(db: AsyncSession = Depends(get_db)):
    public, _ = await portal.ensure_vapid_keys(db)
    return {"vapid_public_key": public or ""}


@router.post("/metric")
async def metric(data: MetricRequest, request: Request, db: AsyncSession = Depends(get_db)):
    """Accept a load-performance beacon from the app shell."""
    ctx = _request_context(request)
    try:
        account = await portal.resolve_token(db, data.token)
        await portal.record_metric(
            db,
            metric=data.metric,
            value=data.value,
            path=data.path or "/",
            device=ctx["user_agent"],
            account_id=account.id if account else 0,
        )
        return {"recorded": True}
    except Exception as exc:
        logger.info("metric skipped: %s", exc)
        return {"recorded": False}


# --------------------------------------------------------------------------- #
# member endpoints
# --------------------------------------------------------------------------- #
@router.post("/region")
async def region(data: RegionRequest, db: AsyncSession = Depends(get_db)):
    """Store the member's country so balances also show their own currency."""
    try:
        account = await portal.require_account(db, data.token)
        return {"account": await portal.set_region(db, account, data.country)}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("region failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not save your country.")


@router.post("/dashboard")
async def dashboard(data: TokenRequest, request: Request, db: AsyncSession = Depends(get_db)):
    ctx = _request_context(request)
    try:
        account = await portal.require_account(db, data.token)
        await portal.touch_account(db, account, ctx["ip"], ctx["user_agent"])
        payload = await portal.dashboard_payload(db, account)
        payload["pending_total"] = float(await portal.pending_withdrawal_total(db, account.id))
        payload["countries"] = portal.country_catalogue()
        return payload
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("dashboard failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not load your account right now.")


@router.post("/methods")
async def methods(data: TokenRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_account(db, data.token)
        return {
            "methods": await portal.list_methods(db, surface="withdraw"),
            "deposit_methods": await portal.list_methods(db, surface="deposit"),
            "support_fee": await portal.support_fee(db),
        }
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("methods failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not load the available options.")


@router.post("/withdraw")
async def withdraw(data: WithdrawRequest, db: AsyncSession = Depends(get_db)):
    try:
        account = await portal.require_account(db, data.token)
        transaction = await portal.create_withdrawal(
            db,
            account=account,
            method_id=data.method_id,
            amount=data.amount,
            destination=data.destination,
        )
        return {"transaction": transaction}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("withdraw failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not submit your request. Please try again.")


@router.post("/transaction")
async def transaction(data: TransactionRequest, db: AsyncSession = Depends(get_db)):
    try:
        account = await portal.require_account(db, data.token)
        scope = None if account.role == "admin" else account.id
        return {
            "transaction": await portal.get_transaction(db, data.transaction_id, scope),
            "support_fee": await portal.support_fee(db),
            "account": portal.serialize_account(account),
        }
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("transaction failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not load that transaction.")


@router.post("/chat/thread")
async def chat_thread(data: TokenRequest, db: AsyncSession = Depends(get_db)):
    try:
        account = await portal.require_account(db, data.token)
        thread = await portal.get_or_create_thread(db, account)
        await portal.mark_thread_read(db, thread, "user")
        return {
            "thread": portal.serialize_thread(thread),
            "messages": await portal.list_messages(db, thread.id),
            "bucket": portal.MEDIA_BUCKET,
        }
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("chat_thread failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not open the chat. Please try again.")


@router.post("/chat/poll")
async def chat_poll(data: ChatPollRequest, db: AsyncSession = Depends(get_db)):
    try:
        account = await portal.require_account(db, data.token)
        if account.role == "admin" and data.thread_id:
            messages = await portal.list_messages(db, data.thread_id, data.after_id or 0)
            return {"messages": messages}
        thread = await portal.get_or_create_thread(db, account)
        messages = await portal.list_messages(db, thread.id, data.after_id or 0)
        if messages:
            await portal.mark_thread_read(db, thread, "user")
        return {"messages": messages, "thread": portal.serialize_thread(thread)}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("chat_poll failed: %s", exc)
        return {"messages": []}


@router.post("/chat/send")
async def chat_send(data: ChatSendRequest, db: AsyncSession = Depends(get_db)):
    try:
        account = await portal.require_account(db, data.token)
        thread = await portal.get_or_create_thread(db, account)
        message = await portal.post_message(
            db, thread, sender="user", body=data.body or "", image_key=data.image_key or ""
        )
        return {"message": message}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("chat_send failed: %s", exc)
        raise HTTPException(status_code=500, detail="Your message did not send. Please try again.")


@router.post("/notifications")
async def notifications(data: TokenRequest, db: AsyncSession = Depends(get_db)):
    try:
        account = await portal.require_account(db, data.token)
        audience = "admin" if account.role == "admin" else "user"
        items = await portal.list_notifications(db, audience, account.id)
        return {"notifications": items, "unread": await portal.unread_count(db, audience, account.id)}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("notifications failed: %s", exc)
        return {"notifications": [], "unread": 0}


@router.post("/notifications/read")
async def notifications_read(data: TokenRequest, db: AsyncSession = Depends(get_db)):
    try:
        account = await portal.require_account(db, data.token)
        audience = "admin" if account.role == "admin" else "user"
        count = await portal.mark_notifications_read(db, audience, account.id)
        return {"marked": count}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("notifications_read failed: %s", exc)
        return {"marked": 0}


@router.post("/push/register")
async def push_register(data: PushRegisterRequest, request: Request, db: AsyncSession = Depends(get_db)):
    ctx = _request_context(request)
    try:
        account = await portal.require_account(db, data.token)
        await portal.save_push_subscription(
            db,
            account=account,
            endpoint=data.endpoint,
            p256dh=data.p256dh,
            auth_secret=data.auth,
            user_agent=ctx["user_agent"],
        )
        return {"registered": True}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("push_register failed: %s", exc)
        return {"registered": False}


# --------------------------------------------------------------------------- #
# support console endpoints
# --------------------------------------------------------------------------- #
@router.post("/console/overview")
async def console_overview(data: TokenRequest, request: Request, db: AsyncSession = Depends(get_db)):
    ctx = _request_context(request)
    try:
        account = await portal.require_admin(db, data.token)
        await portal.touch_account(db, account, ctx["ip"], ctx["user_agent"])
        return await portal.console_overview(db)
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_overview failed: %s", exc)
        raise HTTPException(status_code=500, detail="The console could not load. Please retry.")


@router.post("/console/thread")
async def console_thread(data: ThreadRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        result = await db.execute(select(Chat_threads).where(Chat_threads.id == data.thread_id))
        thread = result.scalars().first()
        if not thread:
            raise portal.PortalError("That conversation no longer exists.", status_code=404)
        await portal.mark_thread_read(db, thread, "support")
        return {
            "thread": portal.serialize_thread(thread),
            "messages": await portal.list_messages(db, thread.id),
            "bucket": portal.MEDIA_BUCKET,
        }
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_thread failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not open that conversation.")


@router.post("/console/reply")
async def console_reply(data: ThreadReplyRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        result = await db.execute(select(Chat_threads).where(Chat_threads.id == data.thread_id))
        thread = result.scalars().first()
        if not thread:
            raise portal.PortalError("That conversation no longer exists.", status_code=404)
        message = await portal.post_message(
            db, thread, sender="support", body=data.body or "", image_key=data.image_key or ""
        )
        return {"message": message}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_reply failed: %s", exc)
        raise HTTPException(status_code=500, detail="The reply did not send. Please try again.")


@router.post("/console/thread/close")
async def console_thread_close(data: ThreadCloseRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        thread = await portal.close_thread(db, data.thread_id, bool(data.reopen))
        return {"thread": thread}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_thread_close failed: %s", exc)
        raise HTTPException(status_code=500, detail="We could not update that conversation.")


@router.post("/console/balance")
async def console_balance(data: BalanceRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        account = await portal.adjust_balance(
            db, data.account_id, data.mode, data.amount, data.note or ""
        )
        return {"account": account}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_balance failed: %s", exc)
        raise HTTPException(status_code=500, detail="The balance could not be updated.")


@router.post("/console/withdrawal")
async def console_withdrawal(data: WithdrawalUpdateRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        tx = await portal.update_withdrawal(
            db, data.transaction_id, data.status, data.support_message or ""
        )
        return {"transaction": tx}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_withdrawal failed: %s", exc)
        raise HTTPException(status_code=500, detail="The request could not be updated.")


@router.post("/console/method")
async def console_method(data: MethodRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        payload: Dict[str, Any] = data.model_dump()
        payload.pop("token", None)
        method = await portal.upsert_method(db, payload)
        return {"method": method}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_method failed: %s", exc)
        raise HTTPException(status_code=500, detail="The option could not be saved.")


@router.post("/console/method/delete")
async def console_method_delete(data: MethodDeleteRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        await portal.delete_method(db, data.method_id)
        return {"deleted": True}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_method_delete failed: %s", exc)
        raise HTTPException(status_code=500, detail="The option could not be removed.")


@router.post("/console/broadcast")
async def console_broadcast(data: BroadcastRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        return await portal.broadcast(db, data.title, data.body)
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_broadcast failed: %s", exc)
        raise HTTPException(status_code=500, detail="The announcement could not be sent.")


@router.post("/console/account_status")
async def console_account_status(data: AccountStatusRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        account = await portal.set_account_status(db, data.account_id, data.status)
        return {"account": account}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_account_status failed: %s", exc)
        raise HTTPException(status_code=500, detail="The account could not be updated.")


@router.post("/console/fee")
async def console_fee(data: FeeRequest, db: AsyncSession = Depends(get_db)):
    """Edit the support fee amount and the message members read."""
    try:
        await portal.require_admin(db, data.token)
        return {"support_fee": await portal.save_support_fee(db, data.amount, data.message)}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_fee failed: %s", exc)
        raise HTTPException(status_code=500, detail="The fee could not be saved.")


@router.post("/console/password")
async def console_password(data: PasswordRequest, db: AsyncSession = Depends(get_db)):
    """Let support staff rotate their own password from inside the live app."""
    try:
        await portal.require_admin(db, data.token)
        await portal.change_admin_password(db, data.current_password, data.new_password)
        return {"updated": True}
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_password failed: %s", exc)
        raise HTTPException(status_code=500, detail="The password could not be changed.")


@router.post("/console/engage")
async def console_engage(data: TokenRequest, db: AsyncSession = Depends(get_db)):
    """Run the inactivity re-engagement sweep immediately."""
    try:
        await portal.require_admin(db, data.token)
        return await portal.sweep_inactive_members(db, force=True)
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_engage failed: %s", exc)
        raise HTTPException(status_code=500, detail="The reminder sweep could not run.")


@router.post("/console/performance")
async def console_performance(data: TokenRequest, db: AsyncSession = Depends(get_db)):
    try:
        await portal.require_admin(db, data.token)
        return await portal.performance_summary(db)
    except portal.PortalError as exc:
        raise _fail(exc)
    except Exception as exc:
        logger.error("console_performance failed: %s", exc)
        return {"metrics": []}

# --------------------------------------------------------------------------- #
# media (chat pictures, method icons) - authorised by the portal session token
# --------------------------------------------------------------------------- #
class MediaRequest(BaseModel):
    token: str
    object_key: str


def _safe_media_key(key: str) -> str:
    key = (key or "").strip().lstrip("/")
    if not key or ".." in key or len(key) > 200:
        raise HTTPException(status_code=400, detail="Invalid file name.")
    return key


@router.post("/media/upload_url")
async def media_upload_url(data: MediaRequest, db: AsyncSession = Depends(get_db)):
    """Presigned upload link so members and support can attach pictures."""
    from schemas.storage import FileUpDownRequest
    from services.storage import StorageService

    try:
        await portal.require_account(db, data.token)
        key = _safe_media_key(data.object_key)
        result = await StorageService().create_upload_url(
            FileUpDownRequest(bucket_name=portal.MEDIA_BUCKET, object_key=key)
        )
        return {"upload_url": result.upload_url, "object_key": key}
    except portal.PortalError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("media upload url failed: %s", exc)
        raise HTTPException(status_code=500, detail="The picture could not be uploaded. Please try again.")


@router.post("/media/download_url")
async def media_download_url(data: MediaRequest, db: AsyncSession = Depends(get_db)):
    from schemas.storage import FileUpDownRequest
    from services.storage import StorageService

    try:
        await portal.require_account(db, data.token)
        key = _safe_media_key(data.object_key)
        result = await StorageService().create_download_url(
            FileUpDownRequest(bucket_name=portal.MEDIA_BUCKET, object_key=key)
        )
        return {"download_url": result.download_url or ""}
    except portal.PortalError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc))
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("media download url failed: %s", exc)
        raise HTTPException(status_code=500, detail="Picture unavailable.")
