"""Business logic for the 1inch Reward portal.

Everything that must not be forgeable from the browser lives here: session
tokens, balance authority, transactions, cash outs, live chat, visitor
tracking, currency preferences, admin-editable settings and notification /
web-push fan-out.
"""

import hashlib
import hmac
import json
import logging
import os
import random
import secrets
import time
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from models.accounts import Accounts
from models.app_settings import App_settings
from models.chat_messages import Chat_messages
from models.chat_threads import Chat_threads
from models.notifications import Notifications
from models.perf_metrics import Perf_metrics
from models.push_subscriptions import Push_subscriptions
from models.transactions import Transactions
from models.visitor_logs import Visitor_logs
from models.withdrawal_methods import Withdrawal_methods

logger = logging.getLogger(__name__)

BRAND_NAME = "1inch Reward"

ADMIN_USERNAME = "real1invhadmin"
ADMIN_BOOTSTRAP_PASSWORD = "Realadminof26$"

BALANCE_MIN = Decimal("15662.66")
BALANCE_MAX = Decimal("58662.66")

MEDIA_BUCKET = "portal_media"
VISIT_NOTIFY_THROTTLE_SECONDS = 600

SETTING_TOKEN_SECRET = "portal_token_secret"
SETTING_VAPID_PUBLIC = "vapid_public_key"
SETTING_VAPID_PRIVATE = "vapid_private_key"
SETTING_ADMIN_DIGEST = "admin_password_digest"
SETTING_FEE_AMOUNT = "support_fee_amount"
SETTING_FEE_MESSAGE = "support_fee_message"
SETTING_LAST_SWEEP = "engagement_last_sweep"

DEFAULT_FEE_AMOUNT = "1.00"
DEFAULT_FEE_MESSAGE = (
    "A one-time $1.00 support fee applies when an agent finalises your cash out. "
    "It covers the manual review and the transfer to your chosen destination, and "
    "an agent will confirm it with you in chat before anything is released."
)

# Days of silence before we re-engage a member on their device.
INACTIVE_NUDGE_DAYS = 5
# Do not sweep more often than this, whatever the traffic.
SWEEP_INTERVAL_SECONDS = 3600

# --------------------------------------------------------------------------- #
# currency
# --------------------------------------------------------------------------- #
# code -> (symbol, units per 1 USD). Rates are indicative reference values used
# only to present a familiar secondary figure; USD remains authoritative.
CURRENCIES: Dict[str, Tuple[str, float]] = {
    "USD": ("$", 1.0),
    "EUR": ("€", 0.92),
    "GBP": ("£", 0.79),
    "CAD": ("C$", 1.36),
    "AUD": ("A$", 1.52),
    "NZD": ("NZ$", 1.64),
    "JPY": ("¥", 157.0),
    "CNY": ("CN¥", 7.24),
    "INR": ("₹", 83.4),
    "NGN": ("₦", 1540.0),
    "GHS": ("GH₵", 15.2),
    "KES": ("KSh", 129.0),
    "ZAR": ("R", 18.4),
    "EGP": ("E£", 48.5),
    "BRL": ("R$", 5.42),
    "MXN": ("MX$", 17.1),
    "ARS": ("AR$", 905.0),
    "COP": ("CO$", 3950.0),
    "PHP": ("₱", 58.2),
    "IDR": ("Rp", 16150.0),
    "MYR": ("RM", 4.71),
    "SGD": ("S$", 1.35),
    "THB": ("฿", 36.5),
    "VND": ("₫", 25400.0),
    "PKR": ("₨", 278.0),
    "BDT": ("৳", 117.0),
    "TRY": ("₺", 32.4),
    "AED": ("AED", 3.67),
    "SAR": ("SAR", 3.75),
    "CHF": ("CHF", 0.90),
    "SEK": ("kr", 10.6),
    "NOK": ("kr", 10.7),
    "DKK": ("kr", 6.87),
    "PLN": ("zł", 4.02),
    "CZK": ("Kč", 23.2),
    "RON": ("lei", 4.58),
    "UAH": ("₴", 40.2),
    "KRW": ("₩", 1370.0),
    "HKD": ("HK$", 7.81),
    "TWD": ("NT$", 32.3),
    "ILS": ("₪", 3.71),
    "CLP": ("CL$", 945.0),
    "PEN": ("S/", 3.75),
    "MAD": ("MAD", 9.92),
    "TZS": ("TSh", 2640.0),
    "UGX": ("USh", 3760.0),
    "XOF": ("CFA", 604.0),
    "XAF": ("FCFA", 604.0),
}

# Country name -> ISO currency code. Ordered for a clean picker.
COUNTRIES: List[Tuple[str, str]] = [
    ("United States", "USD"),
    ("United Kingdom", "GBP"),
    ("Canada", "CAD"),
    ("Australia", "AUD"),
    ("New Zealand", "NZD"),
    ("Ireland", "EUR"),
    ("Germany", "EUR"),
    ("France", "EUR"),
    ("Spain", "EUR"),
    ("Italy", "EUR"),
    ("Netherlands", "EUR"),
    ("Belgium", "EUR"),
    ("Austria", "EUR"),
    ("Portugal", "EUR"),
    ("Greece", "EUR"),
    ("Finland", "EUR"),
    ("Switzerland", "CHF"),
    ("Sweden", "SEK"),
    ("Norway", "NOK"),
    ("Denmark", "DKK"),
    ("Poland", "PLN"),
    ("Czechia", "CZK"),
    ("Romania", "RON"),
    ("Ukraine", "UAH"),
    ("Türkiye", "TRY"),
    ("Israel", "ILS"),
    ("United Arab Emirates", "AED"),
    ("Saudi Arabia", "SAR"),
    ("Egypt", "EGP"),
    ("Morocco", "MAD"),
    ("Nigeria", "NGN"),
    ("Ghana", "GHS"),
    ("Kenya", "KES"),
    ("Tanzania", "TZS"),
    ("Uganda", "UGX"),
    ("South Africa", "ZAR"),
    ("Ivory Coast", "XOF"),
    ("Senegal", "XOF"),
    ("Cameroon", "XAF"),
    ("India", "INR"),
    ("Pakistan", "PKR"),
    ("Bangladesh", "BDT"),
    ("China", "CNY"),
    ("Hong Kong", "HKD"),
    ("Taiwan", "TWD"),
    ("Japan", "JPY"),
    ("South Korea", "KRW"),
    ("Singapore", "SGD"),
    ("Malaysia", "MYR"),
    ("Indonesia", "IDR"),
    ("Thailand", "THB"),
    ("Vietnam", "VND"),
    ("Philippines", "PHP"),
    ("Brazil", "BRL"),
    ("Mexico", "MXN"),
    ("Argentina", "ARS"),
    ("Colombia", "COP"),
    ("Chile", "CLP"),
    ("Peru", "PEN"),
]

COUNTRY_TO_CURRENCY = {name: code for name, code in COUNTRIES}


class PortalError(Exception):
    """Raised for expected, user-facing failures."""

    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.isoformat()
    return str(value)


def _parse_iso(value: Any) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    try:
        parsed = datetime.fromisoformat(str(value))
    except ValueError:
        return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def _money(value: Any) -> float:
    if value is None:
        return 0.0
    return round(float(value), 2)


def currency_meta(code: Optional[str]) -> Dict[str, Any]:
    upper = (code or "USD").upper()
    symbol, rate = CURRENCIES.get(upper, CURRENCIES["USD"])
    return {"code": upper, "symbol": symbol, "rate": rate}


def country_catalogue() -> List[Dict[str, Any]]:
    return [
        {"country": name, **currency_meta(code)}
        for name, code in COUNTRIES
    ]


async def get_setting(db: AsyncSession, key: str) -> Optional[str]:
    result = await db.execute(select(App_settings).where(App_settings.setting_key == key))
    row = result.scalars().first()
    return row.setting_value if row else None


async def set_setting(db: AsyncSession, key: str, value: str) -> None:
    result = await db.execute(select(App_settings).where(App_settings.setting_key == key))
    row = result.scalars().first()
    if row:
        row.setting_value = value
    else:
        db.add(App_settings(setting_key=key, setting_value=value))


async def _token_secret(db: AsyncSession) -> str:
    secret = await get_setting(db, SETTING_TOKEN_SECRET)
    if not secret:
        secret = secrets.token_hex(32)
        await set_setting(db, SETTING_TOKEN_SECRET, secret)
        await db.commit()
    return secret


def _hash_password(username_lower: str, password: str) -> str:
    salted = f"1inch-reward::{username_lower}::{password}"
    return hashlib.sha256(salted.encode("utf-8")).hexdigest()


def _legacy_hash_password(username_lower: str, password: str) -> str:
    """Digest used before the rebrand — accepted once, then upgraded."""
    salted = f"1inch-desk::{username_lower}::{password}"
    return hashlib.sha256(salted.encode("utf-8")).hexdigest()


async def make_token(db: AsyncSession, account: Accounts) -> str:
    secret = await _token_secret(db)
    payload = f"{account.id}:{account.role}:{int(time.time())}"
    signature = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
    return f"{payload}:{signature}"


async def resolve_token(db: AsyncSession, token: Optional[str]) -> Optional[Accounts]:
    if not token or token.count(":") != 3:
        return None
    account_id, role, issued_at, signature = token.split(":")
    secret = await _token_secret(db)
    payload = f"{account_id}:{role}:{issued_at}"
    expected = hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        return None
    try:
        numeric_id = int(account_id)
    except ValueError:
        return None
    result = await db.execute(select(Accounts).where(Accounts.id == numeric_id))
    return result.scalars().first()


async def require_account(db: AsyncSession, token: Optional[str]) -> Accounts:
    account = await resolve_token(db, token)
    if not account:
        raise PortalError("Your session has expired. Please sign in again.", status_code=401)
    if (account.status or "active") != "active":
        raise PortalError("This account is currently on hold. Please contact support.", status_code=403)
    return account


async def require_admin(db: AsyncSession, token: Optional[str]) -> Accounts:
    account = await require_account(db, token)
    if account.role != "admin":
        raise PortalError("You do not have access to this area.", status_code=403)
    return account


def client_ip(headers: Dict[str, str], fallback: Optional[str]) -> str:
    for key in ("x-forwarded-for", "x-real-ip", "cf-connecting-ip", "true-client-ip"):
        raw = headers.get(key)
        if raw:
            return raw.split(",")[0].strip()
    return fallback or "unknown"


# --------------------------------------------------------------------------- #
# admin credentials & settings
# --------------------------------------------------------------------------- #
async def admin_digest(db: AsyncSession) -> str:
    """Current admin password digest, seeded from the bootstrap password once."""
    stored = await get_setting(db, SETTING_ADMIN_DIGEST)
    if stored:
        return stored
    seeded = _hash_password(ADMIN_USERNAME.lower(), ADMIN_BOOTSTRAP_PASSWORD)
    await set_setting(db, SETTING_ADMIN_DIGEST, seeded)
    await db.commit()
    return seeded


async def change_admin_password(db: AsyncSession, current: str, new: str) -> None:
    current = current or ""
    new = (new or "").strip()
    stored = await admin_digest(db)
    if _hash_password(ADMIN_USERNAME.lower(), current) != stored:
        raise PortalError("Your current password is incorrect.", status_code=401)
    if len(new) < 8:
        raise PortalError("Choose a new password with at least 8 characters.")
    if new == current:
        raise PortalError("The new password must be different from the current one.")

    digest = _hash_password(ADMIN_USERNAME.lower(), new)
    await set_setting(db, SETTING_ADMIN_DIGEST, digest)

    result = await db.execute(select(Accounts).where(Accounts.role == "admin"))
    for row in result.scalars().all():
        row.secret_digest = digest
    await db.commit()


async def support_fee(db: AsyncSession) -> Dict[str, Any]:
    raw_amount = await get_setting(db, SETTING_FEE_AMOUNT)
    if raw_amount is None:
        await set_setting(db, SETTING_FEE_AMOUNT, DEFAULT_FEE_AMOUNT)
        await set_setting(db, SETTING_FEE_MESSAGE, DEFAULT_FEE_MESSAGE)
        await db.commit()
        raw_amount = DEFAULT_FEE_AMOUNT
    message = await get_setting(db, SETTING_FEE_MESSAGE) or DEFAULT_FEE_MESSAGE
    try:
        amount = _money(Decimal(str(raw_amount)))
    except Exception:
        amount = _money(Decimal(DEFAULT_FEE_AMOUNT))
    return {"amount": amount, "message": message}


async def save_support_fee(db: AsyncSession, amount: float, message: str) -> Dict[str, Any]:
    try:
        value = Decimal(str(amount)).quantize(Decimal("0.01"))
    except Exception:
        raise PortalError("Enter a valid fee amount.")
    if value < 0:
        raise PortalError("The fee cannot be negative.")
    text = (message or "").strip()
    if len(text) < 10:
        raise PortalError("Write a short explanation members can understand.")
    await set_setting(db, SETTING_FEE_AMOUNT, f"{value:.2f}")
    await set_setting(db, SETTING_FEE_MESSAGE, text)
    await db.commit()
    return {"amount": _money(value), "message": text}


# --------------------------------------------------------------------------- #
# serialization
# --------------------------------------------------------------------------- #
def serialize_account(account: Accounts, include_private: bool = False) -> Dict[str, Any]:
    meta = currency_meta(account.currency)
    data = {
        "id": account.id,
        "username": account.username,
        "role": account.role,
        "balance": _money(account.balance),
        "status": account.status or "active",
        "country": account.country or "",
        "currency": meta["code"],
        "currency_symbol": meta["symbol"],
        "currency_rate": meta["rate"],
        "needs_region": not bool(account.country),
        "created_at": _iso(account.created_at),
    }
    if include_private:
        data.update(
            {
                "ip_address": account.ip_address or "unknown",
                "last_ip": account.last_ip or account.ip_address or "unknown",
                "user_agent": account.user_agent or "",
                "last_seen_at": account.last_seen_at,
            }
        )
    return data


def serialize_transaction(tx: Transactions) -> Dict[str, Any]:
    return {
        "id": tx.id,
        "account_id": tx.account_id,
        "reference": tx.reference or f"TX-{tx.id}",
        "kind": tx.kind,
        "amount": _money(tx.amount),
        "status": tx.status,
        "method": tx.method or "",
        "destination": tx.destination or "",
        "note": tx.note or "",
        "support_message": tx.support_message or "",
        "created_at": _iso(tx.created_at),
        "updated_at": _iso(tx.updated_at),
    }


def serialize_method(method: Withdrawal_methods) -> Dict[str, Any]:
    return {
        "id": method.id,
        "name": method.name,
        "kind": method.kind or "custom",
        "field_label": method.field_label or "Account details",
        "field_hint": method.field_hint or "",
        "address_label": method.address_label or "",
        "address_value": method.address_value or "",
        "instructions": method.instructions or "",
        "icon_key": method.icon_key or "",
        "deposit_enabled": True if method.deposit_enabled is None else bool(method.deposit_enabled),
        "withdraw_enabled": True if method.withdraw_enabled is None else bool(method.withdraw_enabled),
        "enabled": True if method.enabled is None else bool(method.enabled),
        "sort_order": method.sort_order or 0,
    }


def serialize_thread(thread: Chat_threads) -> Dict[str, Any]:
    return {
        "id": thread.id,
        "account_id": thread.account_id,
        "username": thread.username or "",
        "status": thread.status or "open",
        "last_message": thread.last_message or "",
        "last_message_at": thread.last_message_at,
        "unread_support": thread.unread_support or 0,
        "unread_user": thread.unread_user or 0,
        "created_at": _iso(thread.created_at),
    }


def serialize_message(message: Chat_messages) -> Dict[str, Any]:
    return {
        "id": message.id,
        "thread_id": message.thread_id,
        "sender": message.sender,
        "body": message.body or "",
        "image_bucket": message.image_bucket or "",
        "image_key": message.image_key or "",
        "created_at": _iso(message.created_at),
    }


def serialize_notification(item: Notifications) -> Dict[str, Any]:
    return {
        "id": item.id,
        "audience": item.audience,
        "account_id": item.account_id or 0,
        "title": item.title,
        "body": item.body,
        "kind": item.kind or "info",
        "is_read": bool(item.is_read),
        "link": item.link or "",
        "created_at": _iso(item.created_at),
    }


def serialize_visitor(item: Visitor_logs) -> Dict[str, Any]:
    return {
        "id": item.id,
        "ip_address": item.ip_address,
        "account_id": item.account_id or 0,
        "username": item.username or "",
        "user_agent": item.user_agent or "",
        "event": item.event,
        "path": item.path or "/",
        "visit_count": item.visit_count or 1,
        "last_seen_at": item.last_seen_at,
    }


# --------------------------------------------------------------------------- #
# push notifications
# --------------------------------------------------------------------------- #
async def ensure_vapid_keys(db: AsyncSession) -> Tuple[Optional[str], Optional[str]]:
    """Return (public, private) VAPID keys, generating them once if possible."""
    public = await get_setting(db, SETTING_VAPID_PUBLIC)
    private = await get_setting(db, SETTING_VAPID_PRIVATE)
    if public and private:
        return public, private

    env_public = os.environ.get("VAPID_PUBLIC_KEY")
    env_private = os.environ.get("VAPID_PRIVATE_KEY")
    if env_public and env_private:
        await set_setting(db, SETTING_VAPID_PUBLIC, env_public)
        await set_setting(db, SETTING_VAPID_PRIVATE, env_private)
        await db.commit()
        return env_public, env_private

    try:
        import base64

        from cryptography.hazmat.primitives import serialization
        from py_vapid import Vapid02

        vapid = Vapid02()
        vapid.generate_keys()
        raw_private = vapid.private_key.private_numbers().private_value.to_bytes(32, "big")
        raw_public = vapid.public_key.public_bytes(
            serialization.Encoding.X962,
            serialization.PublicFormat.UncompressedPoint,
        )
        public = base64.urlsafe_b64encode(raw_public).decode().rstrip("=")
        private = base64.urlsafe_b64encode(raw_private).decode().rstrip("=")
        await set_setting(db, SETTING_VAPID_PUBLIC, public)
        await set_setting(db, SETTING_VAPID_PRIVATE, private)
        await db.commit()
        return public, private
    except Exception as exc:  # pragma: no cover - optional dependency
        logger.warning("VAPID key generation unavailable: %s", exc)
        return None, None


async def _push_targets(
    db: AsyncSession, audience: str, account_id: Optional[int]
) -> List[Push_subscriptions]:
    stmt = select(Push_subscriptions)
    if audience == "admin":
        stmt = stmt.where(Push_subscriptions.role == "admin")
    elif audience == "broadcast":
        stmt = stmt.where(Push_subscriptions.role == "user")
    else:
        if not account_id:
            return []
        stmt = stmt.where(Push_subscriptions.account_id == account_id)
    result = await db.execute(stmt)
    return list(result.scalars().all())


async def _send_web_push(
    db: AsyncSession,
    subscriptions: List[Push_subscriptions],
    payload: Dict[str, Any],
) -> int:
    """Best-effort web push. Never raises into the caller. Returns delivered count."""
    if not subscriptions:
        return 0
    try:
        from pywebpush import webpush
    except Exception as exc:  # pragma: no cover - optional dependency
        logger.info("pywebpush unavailable, skipping device push: %s", exc)
        return 0

    _, private = await ensure_vapid_keys(db)
    if not private:
        return 0

    body = json.dumps(payload)
    delivered = 0
    stale: List[Push_subscriptions] = []
    for sub in subscriptions:
        try:
            webpush(
                subscription_info={
                    "endpoint": sub.endpoint,
                    "keys": {"p256dh": sub.p256dh, "auth": sub.auth_secret},
                },
                data=body,
                vapid_private_key=private,
                vapid_claims={"sub": "mailto:support@1inch-reward.app"},
                timeout=6,
            )
            delivered += 1
        except Exception as exc:  # pragma: no cover - network dependent
            text = str(exc)
            if "410" in text or "404" in text:
                stale.append(sub)
            logger.info("Push delivery failed for one device: %s", exc)

    # Drop endpoints the browser vendor has permanently retired.
    if stale:
        for sub in stale:
            await db.delete(sub)
        await db.commit()
    return delivered


async def notify(
    db: AsyncSession,
    audience: str,
    title: str,
    body: str,
    kind: str = "info",
    account_id: Optional[int] = None,
    link: str = "",
    push: bool = True,
) -> Notifications:
    """Persist an in-app notification and fan it out to devices."""
    record = Notifications(
        audience=audience,
        account_id=account_id or 0,
        title=title,
        body=body,
        kind=kind,
        is_read=False,
        link=link,
    )
    db.add(record)
    await db.commit()

    if push:
        subs = await _push_targets(db, audience, account_id)
        await _send_web_push(db, subs, {"title": title, "body": body, "link": link})
    return record


# --------------------------------------------------------------------------- #
# re-engagement: keep notifications arriving even when nobody opens the app
# --------------------------------------------------------------------------- #
async def sweep_inactive_members(db: AsyncSession, force: bool = False) -> Dict[str, Any]:
    """Push a reminder to members who have not opened the app for a while.

    Called opportunistically from ordinary traffic (any visit, any poll) so it
    needs no scheduler. Throttled globally, and once per member per window, so
    a member who disappears for five days still gets a device notification.
    """
    now = _now()
    if not force:
        last = _parse_iso(await get_setting(db, SETTING_LAST_SWEEP))
        if last and (now - last).total_seconds() < SWEEP_INTERVAL_SECONDS:
            return {"checked": 0, "nudged": 0, "skipped": True}

    await set_setting(db, SETTING_LAST_SWEEP, _iso(now) or "")
    await db.commit()

    cutoff = now - timedelta(days=INACTIVE_NUDGE_DAYS)
    result = await db.execute(select(Accounts).where(Accounts.role == "user"))
    accounts = list(result.scalars().all())

    nudged = 0
    for account in accounts:
        if (account.status or "active") != "active":
            continue
        seen = _parse_iso(account.last_seen_at) or _parse_iso(account.created_at)
        if seen and seen > cutoff:
            continue
        nudged_at = _parse_iso(account.nudged_at)
        if nudged_at and (now - nudged_at) < timedelta(days=INACTIVE_NUDGE_DAYS):
            continue

        subs = await _push_targets(db, "user", account.id)
        if not subs:
            continue

        account.nudged_at = _iso(now)
        await db.commit()

        title = f"Your {BRAND_NAME} balance is waiting"
        body = (
            f"It has been a few days, {account.username}. Open {BRAND_NAME} to review your "
            "balance, check your reward activity or start a cash out — support is online now."
        )
        await notify(
            db,
            audience="user",
            account_id=account.id,
            title=title,
            body=body,
            kind="reminder",
            link="/dashboard",
        )
        nudged += 1

    return {"checked": len(accounts), "nudged": nudged, "skipped": False}


# --------------------------------------------------------------------------- #
# performance monitoring
# --------------------------------------------------------------------------- #
async def record_metric(
    db: AsyncSession,
    metric: str,
    value: float,
    path: str = "",
    device: str = "",
    account_id: Optional[int] = None,
) -> None:
    metric = (metric or "").strip()[:60]
    if not metric:
        return
    try:
        numeric = round(float(value), 2)
    except (TypeError, ValueError):
        return
    if numeric < 0 or numeric > 600000:
        return
    db.add(
        Perf_metrics(
            account_id=account_id or 0,
            path=(path or "/")[:160],
            metric=metric,
            value=numeric,
            device=(device or "")[:200],
        )
    )
    await db.commit()


async def performance_summary(db: AsyncSession) -> Dict[str, Any]:
    result = await db.execute(
        select(
            Perf_metrics.metric,
            func.count(Perf_metrics.id),
            func.avg(Perf_metrics.value),
            func.max(Perf_metrics.value),
        ).group_by(Perf_metrics.metric)
    )
    rows = []
    for metric, samples, average, worst in result.all():
        rows.append(
            {
                "metric": metric,
                "samples": int(samples or 0),
                "average_ms": round(float(average or 0), 1),
                "worst_ms": round(float(worst or 0), 1),
            }
        )
    rows.sort(key=lambda row: row["metric"])
    return {"metrics": rows}


# --------------------------------------------------------------------------- #
# visitors
# --------------------------------------------------------------------------- #
async def record_visit(
    db: AsyncSession,
    ip: str,
    user_agent: str,
    path: str,
    event: str = "visit",
    account: Optional[Accounts] = None,
) -> Dict[str, Any]:
    """Upsert the visitor row for this IP and alert support when appropriate."""
    result = await db.execute(
        select(Visitor_logs).where(Visitor_logs.ip_address == ip).order_by(Visitor_logs.id.desc())
    )
    row = result.scalars().first()
    stamp = _iso(_now()) or ""
    should_notify = event in ("signin", "signup")

    if row:
        previous_seen = row.last_seen_at or ""
        row.visit_count = (row.visit_count or 1) + 1
        row.last_seen_at = stamp
        row.user_agent = user_agent or row.user_agent
        row.path = path or row.path
        if account:
            row.account_id = account.id
            row.username = account.username
        if event != "visit":
            row.event = event
        if not should_notify:
            try:
                gap = time.time() - datetime.fromisoformat(previous_seen).timestamp()
            except Exception:
                gap = VISIT_NOTIFY_THROTTLE_SECONDS + 1
            should_notify = gap > VISIT_NOTIFY_THROTTLE_SECONDS
    else:
        row = Visitor_logs(
            ip_address=ip,
            account_id=account.id if account else 0,
            username=account.username if account else "",
            user_agent=user_agent,
            event=event,
            path=path or "/",
            visit_count=1,
            last_seen_at=stamp,
        )
        db.add(row)
        should_notify = True

    await db.commit()

    if should_notify and (not account or account.role != "admin"):
        label = {"visit": "New visitor", "signin": "Member signed in", "signup": "New member joined"}.get(
            event, "Visitor activity"
        )
        who = account.username if account else f"Guest from {ip}"
        await notify(
            db,
            audience="admin",
            title=label,
            body=f"{who} · IP {ip}",
            kind=event,
            link="/console?tab=visitors",
        )

    # Any traffic keeps the re-engagement sweep alive without a scheduler.
    try:
        await sweep_inactive_members(db)
    except Exception as exc:  # pragma: no cover - never break a page load
        logger.info("engagement sweep skipped: %s", exc)

    return serialize_visitor(row)


# --------------------------------------------------------------------------- #
# accounts
# --------------------------------------------------------------------------- #
def _starting_balance() -> Decimal:
    span = int((BALANCE_MAX - BALANCE_MIN) * 100)
    offset = Decimal(random.randint(0, span)) / Decimal(100)
    return (BALANCE_MIN + offset).quantize(Decimal("0.01"))


async def _seed_income_transaction(db: AsyncSession, account: Accounts) -> None:
    """Write the single reward credit that matches the starting balance."""
    existing = await db.execute(
        select(func.count(Transactions.id)).where(Transactions.account_id == account.id)
    )
    if (existing.scalar() or 0) > 0:
        return
    db.add(
        Transactions(
            account_id=account.id,
            reference=f"RW-{account.id:05d}-{secrets.token_hex(3).upper()}",
            kind="income",
            amount=account.balance,
            status="completed",
            method="Reward credit",
            destination="",
            note="Opening reward balance credited",
            support_message="",
        )
    )
    await db.commit()


async def access_account(
    db: AsyncSession,
    username: str,
    password: str,
    ip: str,
    user_agent: str,
    country: str = "",
) -> Dict[str, Any]:
    """Single entry point used by both members and support staff."""
    username = (username or "").strip()
    password = password or ""
    if len(username) < 2:
        raise PortalError("Please enter a name with at least 2 characters.")
    if len(password) < 4:
        raise PortalError("Your password must be at least 4 characters.")

    lowered = username.lower()
    is_admin_name = lowered == ADMIN_USERNAME.lower()

    result = await db.execute(select(Accounts).where(Accounts.username_lower == lowered))
    account = result.scalars().first()

    if is_admin_name:
        digest = await admin_digest(db)
        if _hash_password(lowered, password) != digest:
            raise PortalError("That name and password do not match.", status_code=401)
        if not account:
            account = Accounts(
                username=ADMIN_USERNAME,
                username_lower=ADMIN_USERNAME.lower(),
                secret_digest=digest,
                role="admin",
                balance=Decimal("0"),
                ip_address=ip,
                last_ip=ip,
                user_agent=user_agent,
                status="active",
                country="United States",
                currency="USD",
                last_seen_at=_iso(_now()),
            )
            db.add(account)
            await db.commit()
        account.role = "admin"
        account.secret_digest = digest
        account.last_ip = ip
        account.user_agent = user_agent
        account.last_seen_at = _iso(_now())
        await db.commit()
        token = await make_token(db, account)
        await record_visit(db, ip, user_agent, "/console", event="signin", account=account)
        return {
            "token": token,
            "account": serialize_account(account, include_private=True),
            "created": False,
        }

    resolved_country = (country or "").strip()
    resolved_currency = COUNTRY_TO_CURRENCY.get(resolved_country, "USD")

    created = False
    if account:
        supplied = _hash_password(lowered, password)
        if account.secret_digest == supplied:
            pass
        elif account.secret_digest == _legacy_hash_password(lowered, password):
            account.secret_digest = supplied  # transparent upgrade after rebrand
        else:
            raise PortalError("That name and password do not match.", status_code=401)
        if (account.status or "active") != "active":
            raise PortalError("This account is on hold. Please contact support.", status_code=403)
        if resolved_country and not account.country:
            account.country = resolved_country
            account.currency = resolved_currency
        account.last_ip = ip
        account.user_agent = user_agent
        account.last_seen_at = _iso(_now())
        await db.commit()
    else:
        account = Accounts(
            username=username,
            username_lower=lowered,
            secret_digest=_hash_password(lowered, password),
            role="user",
            balance=_starting_balance(),
            ip_address=ip,
            last_ip=ip,
            user_agent=user_agent,
            status="active",
            country=resolved_country,
            currency=resolved_currency if resolved_country else "",
            last_seen_at=_iso(_now()),
        )
        db.add(account)
        await db.commit()
        created = True
        await _seed_income_transaction(db, account)

    token = await make_token(db, account)
    await record_visit(
        db, ip, user_agent, "/dashboard", event="signup" if created else "signin", account=account
    )

    if created:
        await notify(
            db,
            audience="user",
            account_id=account.id,
            title=f"Welcome to {BRAND_NAME}",
            body=(
                f"Your account is open with a reward balance of ${_money(account.balance):,.2f}. "
                "Add it to your home screen to keep updates coming."
            ),
            kind="balance",
            link="/dashboard",
        )
    return {"token": token, "account": serialize_account(account), "created": created}


async def set_region(db: AsyncSession, account: Accounts, country: str) -> Dict[str, Any]:
    """Store the member's country and the currency shown next to USD."""
    country = (country or "").strip()
    if country not in COUNTRY_TO_CURRENCY:
        raise PortalError("Please choose your country from the list.")
    account.country = country
    account.currency = COUNTRY_TO_CURRENCY[country]
    await db.commit()
    return serialize_account(account)


async def touch_account(db: AsyncSession, account: Accounts, ip: str, user_agent: str) -> None:
    account.last_ip = ip
    account.last_seen_at = _iso(_now())
    if user_agent:
        account.user_agent = user_agent
    await db.commit()


# --------------------------------------------------------------------------- #
# dashboard / transactions
# --------------------------------------------------------------------------- #
async def list_transactions(db: AsyncSession, account_id: int, limit: int = 50) -> List[Dict[str, Any]]:
    result = await db.execute(
        select(Transactions)
        .where(Transactions.account_id == account_id)
        .order_by(Transactions.id.desc())
        .limit(limit)
    )
    return [serialize_transaction(tx) for tx in result.scalars().all()]


_ICON_BASE = "https://mgx-backend-cdn.metadl.com/generate/images/1586971/2026-09-07"

DEFAULT_METHOD_SEED: List[Dict[str, Any]] = [
    {
        "name": "Bank Transfer",
        "kind": "bank",
        "field_label": "Your bank account details",
        "field_hint": "Account name, number and routing/IBAN",
        "address_label": "Bank account for deposits",
        "address_value": "1inch Reward Ltd - Acct 4021 7788 3106 - Routing 021000021",
        "instructions": "Use your account name as the payment reference so we can match it quickly.",
        "icon_key": _ICON_BASE + "/v7oalhycak3q/method-icon-bank-transfer.png",
        "sort_order": 1,
    },
    {
        "name": "Bitcoin",
        "kind": "crypto",
        "field_label": "Your Bitcoin wallet address",
        "field_hint": "Paste your receiving address",
        "address_label": "Bitcoin wallet address",
        "address_value": "bc1qra9m8x0k4v7yq2sd6h3ln5tzc8wj4pu9gvxe7d",
        "instructions": "Send only on the Bitcoin network. Deposits are credited after one confirmation.",
        "icon_key": _ICON_BASE + "/v7oambacak5q/method-icon-bitcoin.png",
        "sort_order": 2,
    },
    {
        "name": "Cash App",
        "kind": "cashapp",
        "field_label": "Your Cashtag",
        "field_hint": "$yourcashtag",
        "address_label": "Cash App tag for deposits",
        "address_value": "$1inchReward",
        "instructions": "Add your account name in the Cash App note so we can match your payment.",
        "icon_key": _ICON_BASE + "/v7oampycak5a/method-icon-cash-app.png",
        "sort_order": 3,
    },
    {
        "name": "PayPal",
        "kind": "paypal",
        "field_label": "Your PayPal email",
        "field_hint": "you@example.com",
        "address_label": "PayPal address for deposits",
        "address_value": "payments@1inchreward.com",
        "instructions": "Send as Friends and Family where available so the full amount arrives.",
        "icon_key": _ICON_BASE + "/v7oam4ycak4a/method-icon-digital-wallet.png",
        "sort_order": 4,
    },
]


async def ensure_default_methods(db: AsyncSession) -> None:
    """Publish the standard deposit/cash-out destinations once, icons included."""
    result = await db.execute(select(Withdrawal_methods.id).limit(1))
    if result.scalars().first() is not None:
        return
    for seed in DEFAULT_METHOD_SEED:
        db.add(
            Withdrawal_methods(
                name=seed["name"],
                kind=seed["kind"],
                field_label=seed["field_label"],
                field_hint=seed["field_hint"],
                address_label=seed["address_label"],
                address_value=seed["address_value"],
                instructions=seed["instructions"],
                icon_key=seed["icon_key"],
                deposit_enabled=True,
                withdraw_enabled=True,
                enabled=True,
                sort_order=seed["sort_order"],
            )
        )
    await db.commit()


async def list_methods(
    db: AsyncSession,
    only_enabled: bool = True,
    surface: str = "all",
) -> List[Dict[str, Any]]:
    await ensure_default_methods(db)
    result = await db.execute(
        select(Withdrawal_methods).order_by(Withdrawal_methods.sort_order, Withdrawal_methods.id)
    )
    rows = [serialize_method(row) for row in result.scalars().all()]
    if only_enabled:
        rows = [row for row in rows if row["enabled"]]
    if surface == "deposit":
        rows = [row for row in rows if row["deposit_enabled"]]
    elif surface == "withdraw":
        rows = [row for row in rows if row["withdraw_enabled"]]
    return rows


async def dashboard_payload(db: AsyncSession, account: Accounts) -> Dict[str, Any]:
    return {
        "account": serialize_account(account),
        "transactions": await list_transactions(db, account.id),
        "methods": await list_methods(db, surface="withdraw"),
        "deposit_methods": await list_methods(db, surface="deposit"),
        "support_fee": await support_fee(db),
        "unread_notifications": await unread_count(db, "user", account.id),
    }


# --------------------------------------------------------------------------- #
# cash outs
# --------------------------------------------------------------------------- #
async def create_withdrawal(
    db: AsyncSession,
    account: Accounts,
    method_id: int,
    amount: float,
    destination: str,
) -> Dict[str, Any]:
    result = await db.execute(select(Withdrawal_methods).where(Withdrawal_methods.id == method_id))
    method = result.scalars().first()
    if not method or method.enabled is False or method.withdraw_enabled is False:
        raise PortalError("That cash out option is not available right now.")

    try:
        value = Decimal(str(amount)).quantize(Decimal("0.01"))
    except Exception:
        raise PortalError("Please enter a valid amount.")
    if value <= 0:
        raise PortalError("Please enter an amount greater than zero.")

    pending_total = await pending_withdrawal_total(db, account.id)
    available = Decimal(str(_money(account.balance))) - pending_total
    if value > available:
        raise PortalError(f"Your available balance is ${available:,.2f} after pending requests.")
    if not destination.strip():
        raise PortalError(f"Please enter your {method.field_label or 'account details'}.")

    tx = Transactions(
        account_id=account.id,
        reference=f"CO-{account.id:05d}-{secrets.token_hex(3).upper()}",
        kind="withdrawal",
        amount=value,
        status="pending",
        method=method.name,
        destination=destination.strip(),
        note=f"Cash out to {method.name}",
        support_message="",
    )
    db.add(tx)
    await db.commit()
    tx_id = tx.id

    await notify(
        db,
        audience="admin",
        title="New cash out request",
        body=f"{account.username} requested ${value:,.2f} to {method.name}.",
        kind="withdrawal",
        link="/console?tab=withdrawals",
    )
    await notify(
        db,
        audience="user",
        account_id=account.id,
        title="Cash out received",
        body=f"Your ${value:,.2f} request to {method.name} is being processed.",
        kind="withdrawal",
        link=f"/withdraw/status/{tx_id}",
    )
    result = await db.execute(select(Transactions).where(Transactions.id == tx_id))
    return serialize_transaction(result.scalars().first())


async def pending_withdrawal_total(db: AsyncSession, account_id: int) -> Decimal:
    result = await db.execute(
        select(func.coalesce(func.sum(Transactions.amount), 0)).where(
            Transactions.account_id == account_id,
            Transactions.kind == "withdrawal",
            Transactions.status == "pending",
        )
    )
    return Decimal(str(result.scalar() or 0)).quantize(Decimal("0.01"))


async def get_transaction(db: AsyncSession, tx_id: int, account_id: Optional[int] = None) -> Dict[str, Any]:
    result = await db.execute(select(Transactions).where(Transactions.id == tx_id))
    tx = result.scalars().first()
    if not tx or (account_id is not None and tx.account_id != account_id):
        raise PortalError("We could not find that transaction.", status_code=404)
    return serialize_transaction(tx)


# --------------------------------------------------------------------------- #
# live chat
# --------------------------------------------------------------------------- #
async def get_or_create_thread(db: AsyncSession, account: Accounts) -> Chat_threads:
    result = await db.execute(
        select(Chat_threads).where(Chat_threads.account_id == account.id).order_by(Chat_threads.id.desc())
    )
    thread = result.scalars().first()
    if thread:
        if thread.username != account.username:
            thread.username = account.username
            await db.commit()
        return thread
    thread = Chat_threads(
        account_id=account.id,
        username=account.username,
        status="open",
        last_message="",
        last_message_at=_iso(_now()),
        unread_support=0,
        unread_user=0,
    )
    db.add(thread)
    await db.commit()
    return thread


async def list_messages(db: AsyncSession, thread_id: int, after_id: int = 0) -> List[Dict[str, Any]]:
    stmt = select(Chat_messages).where(Chat_messages.thread_id == thread_id)
    if after_id:
        stmt = stmt.where(Chat_messages.id > after_id)
    stmt = stmt.order_by(Chat_messages.id.asc()).limit(300)
    result = await db.execute(stmt)
    return [serialize_message(row) for row in result.scalars().all()]


async def post_message(
    db: AsyncSession,
    thread: Chat_threads,
    sender: str,
    body: str,
    image_key: str = "",
) -> Dict[str, Any]:
    body = (body or "").strip()
    if not body and not image_key:
        raise PortalError("Type a message or attach an image first.")

    message = Chat_messages(
        thread_id=thread.id,
        account_id=thread.account_id,
        sender=sender,
        body=body,
        image_bucket=MEDIA_BUCKET if image_key else "",
        image_key=image_key or "",
    )
    db.add(message)

    preview = body if body else "Sent a photo"
    thread.last_message = preview[:180]
    thread.last_message_at = _iso(_now())
    if sender == "user":
        thread.unread_support = (thread.unread_support or 0) + 1
        thread.status = "open"
    else:
        thread.unread_user = (thread.unread_user or 0) + 1
    await db.commit()
    message_id = message.id

    if sender == "user":
        await notify(
            db,
            audience="admin",
            title=f"Live chat · {thread.username}",
            body=preview[:120],
            kind="chat",
            link="/console?tab=chats",
        )
    else:
        await notify(
            db,
            audience="user",
            account_id=thread.account_id,
            title="Support replied",
            body=preview[:120],
            kind="chat",
            link="/support",
        )

    result = await db.execute(select(Chat_messages).where(Chat_messages.id == message_id))
    return serialize_message(result.scalars().first())


async def mark_thread_read(db: AsyncSession, thread: Chat_threads, reader: str) -> None:
    if reader == "user":
        thread.unread_user = 0
    else:
        thread.unread_support = 0
    await db.commit()


# --------------------------------------------------------------------------- #
# notifications
# --------------------------------------------------------------------------- #
async def unread_count(db: AsyncSession, audience: str, account_id: Optional[int]) -> int:
    stmt = select(func.count(Notifications.id)).where(Notifications.is_read.is_(False))
    if audience == "admin":
        stmt = stmt.where(Notifications.audience == "admin")
    else:
        stmt = stmt.where(
            Notifications.audience.in_(["user", "broadcast"]),
            Notifications.account_id.in_([account_id or 0, 0]),
        )
    result = await db.execute(stmt)
    return int(result.scalar() or 0)


async def list_notifications(
    db: AsyncSession, audience: str, account_id: Optional[int], limit: int = 40
) -> List[Dict[str, Any]]:
    stmt = select(Notifications)
    if audience == "admin":
        stmt = stmt.where(Notifications.audience == "admin")
    else:
        stmt = stmt.where(
            Notifications.audience.in_(["user", "broadcast"]),
            Notifications.account_id.in_([account_id or 0, 0]),
        )
    stmt = stmt.order_by(Notifications.id.desc()).limit(limit)
    result = await db.execute(stmt)
    return [serialize_notification(row) for row in result.scalars().all()]


async def mark_notifications_read(db: AsyncSession, audience: str, account_id: Optional[int]) -> int:
    rows = await list_notifications(db, audience, account_id, limit=200)
    ids = [row["id"] for row in rows if not row["is_read"]]
    if not ids:
        return 0
    result = await db.execute(select(Notifications).where(Notifications.id.in_(ids)))
    for row in result.scalars().all():
        row.is_read = True
    await db.commit()
    return len(ids)


async def save_push_subscription(
    db: AsyncSession,
    account: Accounts,
    endpoint: str,
    p256dh: str,
    auth_secret: str,
    user_agent: str,
) -> None:
    if not endpoint or not p256dh or not auth_secret:
        raise PortalError("This device cannot register for notifications.")
    result = await db.execute(select(Push_subscriptions).where(Push_subscriptions.endpoint == endpoint))
    row = result.scalars().first()
    if row:
        row.account_id = account.id
        row.role = account.role
        row.p256dh = p256dh
        row.auth_secret = auth_secret
        row.user_agent = user_agent
    else:
        db.add(
            Push_subscriptions(
                account_id=account.id,
                role=account.role,
                endpoint=endpoint,
                p256dh=p256dh,
                auth_secret=auth_secret,
                user_agent=user_agent,
            )
        )
    await db.commit()


# --------------------------------------------------------------------------- #
# support console
# --------------------------------------------------------------------------- #
async def console_overview(db: AsyncSession) -> Dict[str, Any]:
    accounts_result = await db.execute(
        select(Accounts).where(Accounts.role == "user").order_by(Accounts.id.desc()).limit(200)
    )
    accounts = list(accounts_result.scalars().all())

    threads_result = await db.execute(select(Chat_threads).order_by(Chat_threads.id.desc()).limit(100))
    threads = list(threads_result.scalars().all())

    visitors_result = await db.execute(select(Visitor_logs).order_by(Visitor_logs.id.desc()).limit(200))
    visitors = list(visitors_result.scalars().all())

    withdrawals_result = await db.execute(
        select(Transactions)
        .where(Transactions.kind == "withdrawal")
        .order_by(Transactions.id.desc())
        .limit(200)
    )
    withdrawals = list(withdrawals_result.scalars().all())

    name_by_id = {acc.id: acc.username for acc in accounts}
    withdrawal_rows = []
    for tx in withdrawals:
        row = serialize_transaction(tx)
        row["username"] = name_by_id.get(tx.account_id, f"Member #{tx.account_id}")
        withdrawal_rows.append(row)

    total_balance = sum(_money(acc.balance) for acc in accounts)
    pending_count = sum(1 for tx in withdrawals if tx.status == "pending")

    subs_result = await db.execute(select(func.count(Push_subscriptions.id)))
    devices = int(subs_result.scalar() or 0)

    return {
        "stats": {
            "users": len(accounts),
            "open_chats": sum(1 for t in threads if (t.status or "open") == "open"),
            "unread_chats": sum(1 for t in threads if (t.unread_support or 0) > 0),
            "visitors": len(visitors),
            "pending_withdrawals": pending_count,
            "total_balance": round(total_balance, 2),
            "devices": devices,
        },
        "accounts": [serialize_account(acc, include_private=True) for acc in accounts],
        "threads": [serialize_thread(t) for t in threads],
        "visitors": [serialize_visitor(v) for v in visitors],
        "withdrawals": withdrawal_rows,
        "methods": await list_methods(db, only_enabled=False),
        "support_fee": await support_fee(db),
        "performance": await performance_summary(db),
        "media_bucket": MEDIA_BUCKET,
        "unread_notifications": await unread_count(db, "admin", None),
    }


async def adjust_balance(
    db: AsyncSession, account_id: int, mode: str, amount: float, note: str
) -> Dict[str, Any]:
    result = await db.execute(select(Accounts).where(Accounts.id == account_id))
    account = result.scalars().first()
    if not account or account.role != "user":
        raise PortalError("That account no longer exists.", status_code=404)

    try:
        value = Decimal(str(amount)).quantize(Decimal("0.01"))
    except Exception:
        raise PortalError("Please enter a valid amount.")

    current = Decimal(str(_money(account.balance)))
    if mode == "set":
        if value < 0:
            raise PortalError("A balance cannot be negative.")
        delta = value - current
        account.balance = value
    elif mode == "credit":
        if value <= 0:
            raise PortalError("Please enter an amount greater than zero.")
        delta = value
        account.balance = current + value
    elif mode == "debit":
        if value <= 0:
            raise PortalError("Please enter an amount greater than zero.")
        if value > current:
            raise PortalError("That is more than the current balance.")
        delta = -value
        account.balance = current - value
    else:
        raise PortalError("Unknown balance action.")

    await db.commit()
    new_balance = _money(account.balance)

    if delta != 0:
        db.add(
            Transactions(
                account_id=account.id,
                reference=f"AD-{account.id:05d}-{secrets.token_hex(3).upper()}",
                kind="income" if delta > 0 else "adjustment",
                amount=abs(delta),
                status="completed",
                method="Reward credit" if delta > 0 else "Balance correction",
                destination="",
                note=note.strip() or ("Reward credited" if delta > 0 else "Balance corrected"),
                support_message="",
            )
        )
        await db.commit()
        await notify(
            db,
            audience="user",
            account_id=account.id,
            title="Balance updated",
            body=f"Your balance is now ${new_balance:,.2f}.",
            kind="balance",
            link="/dashboard",
        )
    return serialize_account(account, include_private=True)


async def update_withdrawal(
    db: AsyncSession, tx_id: int, status: str, support_message: str
) -> Dict[str, Any]:
    result = await db.execute(select(Transactions).where(Transactions.id == tx_id))
    tx = result.scalars().first()
    if not tx or tx.kind != "withdrawal":
        raise PortalError("That request no longer exists.", status_code=404)

    if status not in ("pending", "completed", "declined"):
        raise PortalError("Unknown status.")

    previous = tx.status
    tx.support_message = support_message.strip()
    tx.status = status
    await db.commit()

    if status == "completed" and previous != "completed":
        account_result = await db.execute(select(Accounts).where(Accounts.id == tx.account_id))
        account = account_result.scalars().first()
        if account:
            current = Decimal(str(_money(account.balance)))
            debit = Decimal(str(_money(tx.amount)))
            account.balance = max(Decimal("0"), current - debit)
            await db.commit()

    headline = {
        "pending": "Cash out in progress",
        "completed": "Cash out sent",
        "declined": "Cash out declined",
    }[status]
    await notify(
        db,
        audience="user",
        account_id=tx.account_id,
        title=headline,
        body=support_message.strip()[:160] or f"${_money(tx.amount):,.2f} to {tx.method}.",
        kind="withdrawal",
        link=f"/withdraw/status/{tx.id}",
    )
    return serialize_transaction(tx)


async def upsert_method(db: AsyncSession, payload: Dict[str, Any]) -> Dict[str, Any]:
    method_id = payload.get("id")
    name = (payload.get("name") or "").strip()
    if not name:
        raise PortalError("Give the option a name.")

    if method_id:
        result = await db.execute(select(Withdrawal_methods).where(Withdrawal_methods.id == int(method_id)))
        method = result.scalars().first()
        if not method:
            raise PortalError("That option no longer exists.", status_code=404)
    else:
        method = Withdrawal_methods(name=name, kind=payload.get("kind") or "custom")
        db.add(method)

    method.name = name
    method.kind = (payload.get("kind") or method.kind or "custom").strip()
    method.field_label = (payload.get("field_label") or "Account details").strip()
    method.field_hint = (payload.get("field_hint") or "").strip()
    method.address_label = (payload.get("address_label") or "").strip()
    method.address_value = (payload.get("address_value") or "").strip()
    method.instructions = (payload.get("instructions") or "").strip()
    method.icon_key = (payload.get("icon_key") or "").strip()
    method.deposit_enabled = bool(payload.get("deposit_enabled", True))
    method.withdraw_enabled = bool(payload.get("withdraw_enabled", True))
    method.enabled = bool(payload.get("enabled", True))
    method.sort_order = int(payload.get("sort_order") or 0)
    await db.commit()
    return serialize_method(method)


async def delete_method(db: AsyncSession, method_id: int) -> None:
    result = await db.execute(select(Withdrawal_methods).where(Withdrawal_methods.id == method_id))
    method = result.scalars().first()
    if not method:
        raise PortalError("That option no longer exists.", status_code=404)
    await db.delete(method)
    await db.commit()


async def broadcast(db: AsyncSession, title: str, body: str) -> Dict[str, Any]:
    title = (title or "").strip()
    body = (body or "").strip()
    if not title or not body:
        raise PortalError("Add both a title and a message.")

    record = Notifications(
        audience="broadcast",
        account_id=0,
        title=title,
        body=body,
        kind="broadcast",
        is_read=False,
        link="/dashboard",
    )
    db.add(record)
    await db.commit()

    subs = await _push_targets(db, "broadcast", None)
    delivered = await _send_web_push(db, subs, {"title": title, "body": body, "link": "/dashboard"})
    return {"delivered_devices": delivered, "registered_devices": len(subs)}


async def set_account_status(db: AsyncSession, account_id: int, status: str) -> Dict[str, Any]:
    if status not in ("active", "blocked"):
        raise PortalError("Unknown account status.")
    result = await db.execute(select(Accounts).where(Accounts.id == account_id))
    account = result.scalars().first()
    if not account or account.role != "user":
        raise PortalError("That account no longer exists.", status_code=404)
    account.status = status
    await db.commit()
    return serialize_account(account, include_private=True)


async def close_thread(db: AsyncSession, thread_id: int, reopen: bool = False) -> Dict[str, Any]:
    result = await db.execute(select(Chat_threads).where(Chat_threads.id == thread_id))
    thread = result.scalars().first()
    if not thread:
        raise PortalError("That conversation no longer exists.", status_code=404)
    thread.status = "open" if reopen else "closed"
    await db.commit()

    await notify(
        db,
        audience="user",
        account_id=thread.account_id,
        title="Chat reopened" if reopen else "Chat closed",
        body=(
            "An agent reopened your conversation."
            if reopen
            else "This conversation is closed. You can start a new one any time."
        ),
        kind="chat",
        link="/support",
    )
    return serialize_thread(thread)