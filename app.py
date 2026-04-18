from __future__ import annotations

import base64
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import sqlite3
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlencode, urlparse


BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DATA_DIR = BASE_DIR / "data"
CACHE_DIR = DATA_DIR / "juz_cache"
DB_PATH = DATA_DIR / "khatma.sqlite3"
SESSION_COOKIE = "khatma_session"
QURAN_ENDPOINT = "https://api.alquran.cloud/v1/juz/{juz}/quran-uthmani"
GUEST_EMAIL_DOMAIN = "guest.khatmati.local"
OAUTH_EMAIL_DOMAIN = "oauth.khatmati.local"
APP_BASE_URL = os.environ.get("APP_BASE_URL", "http://127.0.0.1:8000").rstrip("/")
GOOGLE_CLIENT_ID = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
GOOGLE_CLIENT_SECRET = os.environ.get("GOOGLE_CLIENT_SECRET", "").strip()
FACEBOOK_APP_ID = os.environ.get("FACEBOOK_APP_ID", "").strip()
FACEBOOK_APP_SECRET = os.environ.get("FACEBOOK_APP_SECRET", "").strip()
TWILIO_ACCOUNT_SID = os.environ.get("TWILIO_ACCOUNT_SID", "").strip()
TWILIO_AUTH_TOKEN = os.environ.get("TWILIO_AUTH_TOKEN", "").strip()
TWILIO_VERIFY_SERVICE_SID = os.environ.get("TWILIO_VERIFY_SERVICE_SID", "").strip()
PHONE_AUTH_MODE = (
    "twilio"
    if TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN and TWILIO_VERIFY_SERVICE_SID
    else "demo"
)
OAUTH_STATES: dict[str, dict] = {}
PHONE_CHALLENGES: dict[str, dict] = {}
QURAN_SURAH_CACHE: dict[int, dict] | None = None
QURAN_CATALOG_CACHE: list[dict] | None = None

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")


class AppError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(8)}"


def db_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def hash_password(password: str, salt: str | None = None) -> str:
    used_salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        bytes.fromhex(used_salt),
        200_000,
    ).hex()
    return f"{used_salt}${digest}"


def verify_password(password: str, stored_value: str) -> bool:
    salt, digest = stored_value.split("$", 1)
    recalculated = hash_password(password, salt).split("$", 1)[1]
    return hmac.compare_digest(digest, recalculated)


def validate_password_strength(password: str) -> None:
    has_letter = any(char.isalpha() for char in password)
    has_number = any(char.isdigit() for char in password)
    only_letters_and_numbers = all(char.isalnum() for char in password)

    if len(password) < 6 or not has_letter or not has_number or not only_letters_and_numbers:
        raise AppError(
            400,
            "كلمة المرور يجب أن تكون 6 أحرف على الأقل وتحتوي على حروف وأرقام فقط بدون رموز. مثال: Ahmed123",
        )
        raise AppError(
            400,
            "كلمة المرور يجب أن تكون 6 أحرف على الأقل وتحتوي على حرف ورقم ورمز خاص واحد على الأقل.",
        )


def init_db() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    conn = db_connection()
    try:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                is_guest INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS khatmas (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                description TEXT,
                visibility TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
                invite_code TEXT NOT NULL UNIQUE,
                owner_id TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
                created_at TEXT NOT NULL,
                FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS participants (
                khatma_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'participant',
                joined_at TEXT NOT NULL,
                PRIMARY KEY (khatma_id, user_id),
                FOREIGN KEY (khatma_id) REFERENCES khatmas(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS juz_status (
                khatma_id TEXT NOT NULL,
                juz_number INTEGER NOT NULL,
                claimed_by TEXT,
                claimed_at TEXT,
                completed_by TEXT,
                completed_at TEXT,
                PRIMARY KEY (khatma_id, juz_number),
                FOREIGN KEY (khatma_id) REFERENCES khatmas(id) ON DELETE CASCADE,
                FOREIGN KEY (claimed_by) REFERENCES users(id) ON DELETE SET NULL,
                FOREIGN KEY (completed_by) REFERENCES users(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS completion_logs (
                id TEXT PRIMARY KEY,
                khatma_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                juz_number INTEGER NOT NULL,
                completed_at TEXT NOT NULL,
                FOREIGN KEY (khatma_id) REFERENCES khatmas(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS oauth_accounts (
                provider TEXT NOT NULL,
                provider_user_id TEXT NOT NULL,
                user_id TEXT NOT NULL,
                created_at TEXT NOT NULL,
                PRIMARY KEY (provider, provider_user_id),
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            );

            CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
            CREATE INDEX IF NOT EXISTS idx_participants_user_id ON participants(user_id);
            CREATE INDEX IF NOT EXISTS idx_completion_logs_user_id ON completion_logs(user_id);
            CREATE INDEX IF NOT EXISTS idx_completion_logs_khatma_id ON completion_logs(khatma_id);
            CREATE INDEX IF NOT EXISTS idx_oauth_accounts_user_id ON oauth_accounts(user_id);
            """
        )
        user_columns = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        if "is_guest" not in user_columns:
            conn.execute(
                "ALTER TABLE users ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 0"
            )
        conn.commit()
    finally:
        conn.close()


def serialize_user(row: sqlite3.Row | None) -> dict | None:
    if row is None:
        return None
    return {
        "id": row["id"],
        "fullName": row["full_name"],
        "email": row["email"],
        "isGuest": bool(row["is_guest"]),
        "createdAt": row["created_at"],
    }


def is_guest_user(row: sqlite3.Row | None) -> bool:
    return row is not None and bool(row["is_guest"])


def provider_settings() -> dict:
    return {
        "google": {
            "enabled": bool(GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET),
            "startPath": "/auth/google/start",
        },
        "facebook": {
            "enabled": bool(FACEBOOK_APP_ID and FACEBOOK_APP_SECRET),
            "startPath": "/auth/facebook/start",
        },
    }


def cleanup_ephemeral_state() -> None:
    now = datetime.now(timezone.utc)
    expired_oauth = [
        key
        for key, value in OAUTH_STATES.items()
        if value["expires_at"] <= now
    ]
    for key in expired_oauth:
        OAUTH_STATES.pop(key, None)

    expired_phone = [
        key
        for key, value in PHONE_CHALLENGES.items()
        if value["expires_at"] <= now
    ]
    for key in expired_phone:
        PHONE_CHALLENGES.pop(key, None)


def oauth_redirect_uri(provider: str) -> str:
    return f"{APP_BASE_URL}/auth/{provider}/callback"


def normalize_phone_number(raw_phone: str) -> str:
    compact = re.sub(r"[^\d+]", "", raw_phone.strip())
    if compact.startswith("00"):
        compact = f"+{compact[2:]}"
    if compact and not compact.startswith("+"):
        compact = f"+{compact}"
    digits_only = re.sub(r"\D", "", compact)
    if len(digits_only) < 8:
        raise AppError(400, "يرجى إدخال رقم هاتف صحيح مع رمز الدولة.")
    return compact


def make_oauth_email(provider: str, provider_user_id: str) -> str:
    safe_id = re.sub(r"[^A-Za-z0-9]+", "", provider_user_id) or secrets.token_hex(6)
    return f"{provider}_{safe_id.lower()}@{OAUTH_EMAIL_DOMAIN}"


def normalize_phone_channel(raw_channel: str) -> str:
    channel = (raw_channel or "sms").strip().lower()
    if channel not in {"sms", "whatsapp"}:
        raise AppError(400, "قناة التحقق غير مدعومة.")
    return channel


def generate_invite_code(conn: sqlite3.Connection) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    while True:
        code = "".join(secrets.choice(alphabet) for _ in range(6))
        exists = conn.execute(
            "SELECT 1 FROM khatmas WHERE invite_code = ?",
            (code,),
        ).fetchone()
        if not exists:
            return code


def create_session(conn: sqlite3.Connection, user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    created_at = now_iso()
    expires_at = (datetime.now(timezone.utc) + timedelta(days=30)).replace(
        microsecond=0
    ).isoformat()
    conn.execute(
        """
        INSERT INTO sessions (token, user_id, created_at, expires_at)
        VALUES (?, ?, ?, ?)
        """,
        (token, user_id, created_at, expires_at),
    )
    return token


def session_cookie_value(token: str) -> str:
    max_age = 60 * 60 * 24 * 30
    secure_suffix = "; Secure" if APP_BASE_URL.startswith("https://") else ""
    return (
        f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure_suffix}"
    )


def cleared_cookie_value() -> str:
    secure_suffix = "; Secure" if APP_BASE_URL.startswith("https://") else ""
    return (
        f"{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax{secure_suffix}; "
        "Expires=Thu, 01 Jan 1970 00:00:00 GMT; Max-Age=0"
    )


def get_session_token(handler: BaseHTTPRequestHandler) -> str | None:
    cookie_header = handler.headers.get("Cookie")
    if not cookie_header:
        return None
    jar = SimpleCookie()
    jar.load(cookie_header)
    morsel = jar.get(SESSION_COOKIE)
    if morsel is None:
        return None
    return morsel.value


def get_current_user(
    conn: sqlite3.Connection, handler: BaseHTTPRequestHandler
) -> sqlite3.Row | None:
    token = get_session_token(handler)
    if not token:
        return None
    row = conn.execute(
        """
        SELECT u.*
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND s.expires_at > ?
        """,
        (token, now_iso()),
    ).fetchone()
    return row


def require_auth(
    conn: sqlite3.Connection, handler: BaseHTTPRequestHandler
) -> sqlite3.Row:
    user = get_current_user(conn, handler)
    if user is None:
        raise AppError(401, "يجب تسجيل الدخول أولاً.")
    return user


def require_registered_user(
    conn: sqlite3.Connection, handler: BaseHTTPRequestHandler
) -> sqlite3.Row:
    user = require_auth(conn, handler)
    if is_guest_user(user):
        raise AppError(403, "هذه الخطوة تحتاج حساباً مسجلاً، وليست مشاركة كضيف.")
    return user


def create_guest_user(conn: sqlite3.Connection, full_name: str) -> tuple[sqlite3.Row, str]:
    clean_name = full_name.strip()
    if len(clean_name) < 2:
        raise AppError(400, "اكتب اسماً واضحاً للمشاركة كضيف.")

    user_id = new_id("guest")
    created_at = now_iso()
    email = f"{user_id}@{GUEST_EMAIL_DOMAIN}"
    password_hash = hash_password(secrets.token_urlsafe(24))
    conn.execute(
        """
        INSERT INTO users (
            id, full_name, email, password_hash, is_guest, created_at
        )
        VALUES (?, ?, ?, ?, 1, ?)
        """,
        (user_id, clean_name, email, password_hash, created_at),
    )
    token = create_session(conn, user_id)
    row = conn.execute(
        "SELECT * FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    return row, token


def upsert_oauth_user(
    conn: sqlite3.Connection,
    provider: str,
    provider_user_id: str,
    full_name: str,
    email: str | None = None,
) -> sqlite3.Row:
    normalized_email = (email or "").strip().lower() or make_oauth_email(
        provider, provider_user_id
    )
    existing = conn.execute(
        """
        SELECT u.*
        FROM oauth_accounts oa
        JOIN users u ON u.id = oa.user_id
        WHERE oa.provider = ? AND oa.provider_user_id = ?
        """,
        (provider, provider_user_id),
    ).fetchone()
    if existing is not None:
        conn.execute(
            """
            UPDATE users
            SET full_name = ?, email = ?, is_guest = 0
            WHERE id = ?
            """,
            (full_name.strip() or existing["full_name"], normalized_email, existing["id"]),
        )
        return conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (existing["id"],),
        ).fetchone()

    user = conn.execute(
        "SELECT * FROM users WHERE email = ?",
        (normalized_email,),
    ).fetchone()
    if user is None:
        user_id = new_id("user")
        conn.execute(
            """
            INSERT INTO users (id, full_name, email, password_hash, is_guest, created_at)
            VALUES (?, ?, ?, ?, 0, ?)
            """,
            (
                user_id,
                full_name.strip() or normalized_email,
                normalized_email,
                hash_password(secrets.token_urlsafe(24)),
                now_iso(),
            ),
        )
        user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user_id,),
        ).fetchone()
    else:
        conn.execute(
            """
            UPDATE users
            SET full_name = ?, is_guest = 0
            WHERE id = ?
            """,
            (full_name.strip() or user["full_name"], user["id"]),
        )
        user = conn.execute(
            "SELECT * FROM users WHERE id = ?",
            (user["id"],),
        ).fetchone()

    conn.execute(
        """
        INSERT OR REPLACE INTO oauth_accounts (
            provider, provider_user_id, user_id, created_at
        )
        VALUES (?, ?, ?, ?)
        """,
        (provider, provider_user_id, user["id"], now_iso()),
    )
    return user


def http_json_request(
    url: str,
    *,
    method: str = "GET",
    data: dict | None = None,
    headers: dict[str, str] | None = None,
    basic_auth: tuple[str, str] | None = None,
) -> dict:
    encoded_data = None
    request_headers = dict(headers or {})
    if data is not None:
        if method.upper() == "GET":
            separator = "&" if "?" in url else "?"
            url = f"{url}{separator}{urlencode(data)}"
        else:
            encoded_data = urlencode(data).encode("utf-8")
            request_headers.setdefault(
                "Content-Type", "application/x-www-form-urlencoded"
            )
    if basic_auth is not None:
        raw = f"{basic_auth[0]}:{basic_auth[1]}".encode("utf-8")
        request_headers["Authorization"] = (
            f"Basic {base64.b64encode(raw).decode('ascii')}"
        )
    request = urllib.request.Request(
        url,
        data=encoded_data,
        headers=request_headers,
        method=method,
    )
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        try:
            payload = json.loads(exc.read().decode("utf-8"))
        except Exception:
            payload = {}
        raise AppError(
            502,
            payload.get("error_description")
            or payload.get("message")
            or "فشل الاتصال بمزوّد تسجيل الدخول الخارجي.",
        ) from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise AppError(
            502,
            "تعذر الوصول إلى مزود تسجيل الدخول الخارجي حالياً.",
        ) from exc


def twilio_request(path: str, data: dict) -> dict:
    return http_json_request(
        f"https://verify.twilio.com/v2/Services/{TWILIO_VERIFY_SERVICE_SID}/{path}",
        method="POST",
        data=data,
        basic_auth=(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN),
    )


def issue_phone_challenge(phone_number: str, channel: str) -> dict:
    normalized_phone = normalize_phone_number(phone_number)
    normalized_channel = normalize_phone_channel(channel)
    if PHONE_AUTH_MODE == "twilio":
        twilio_request(
            "Verifications",
            {"To": normalized_phone, "Channel": normalized_channel},
        )
        return {
            "mode": "twilio",
            "phoneNumber": normalized_phone,
            "channel": normalized_channel,
        }

    code = "".join(secrets.choice("0123456789") for _ in range(6))
    challenge_key = f"{normalized_channel}:{normalized_phone}"
    PHONE_CHALLENGES[challenge_key] = {
        "code": code,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=10),
    }
    return {
        "mode": "demo",
        "phoneNumber": normalized_phone,
        "channel": normalized_channel,
        "demoCode": code,
    }


def verify_phone_challenge(phone_number: str, code: str, channel: str) -> str:
    normalized_phone = normalize_phone_number(phone_number)
    normalized_channel = normalize_phone_channel(channel)
    if PHONE_AUTH_MODE == "twilio":
        response = twilio_request(
            "VerificationCheck",
            {"To": normalized_phone, "Code": code.strip()},
        )
        if response.get("status") != "approved":
            raise AppError(401, "رمز التحقق غير صحيح أو منتهي الصلاحية.")
        return normalized_phone

    challenge_key = f"{normalized_channel}:{normalized_phone}"
    challenge = PHONE_CHALLENGES.get(challenge_key)
    if challenge is None or challenge["expires_at"] <= datetime.now(timezone.utc):
        PHONE_CHALLENGES.pop(challenge_key, None)
        raise AppError(401, "رمز التحقق غير صحيح أو منتهي الصلاحية.")
    if challenge["code"] != code.strip():
        raise AppError(401, "رمز التحقق غير صحيح أو منتهي الصلاحية.")
    PHONE_CHALLENGES.pop(challenge_key, None)
    return normalized_phone


def parse_json_body(handler: BaseHTTPRequestHandler) -> dict:
    length = int(handler.headers.get("Content-Length", "0") or "0")
    if length == 0:
        return {}
    raw_body = handler.rfile.read(length)
    if not raw_body:
        return {}
    try:
        payload = json.loads(raw_body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise AppError(400, "البيانات المرسلة غير صالحة.") from exc
    if not isinstance(payload, dict):
        raise AppError(400, "صيغة البيانات يجب أن تكون كائناً JSON.")
    return payload


def json_response(
    handler: BaseHTTPRequestHandler,
    payload: dict,
    status: int = 200,
    headers: dict[str, str] | None = None,
) -> None:
    raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(raw)))
    handler.send_header("Cache-Control", "no-store")
    for key, value in (headers or {}).items():
        handler.send_header(key, value)
    handler.end_headers()
    if handler.command != "HEAD":
        handler.wfile.write(raw)


def error_response(handler: BaseHTTPRequestHandler, status: int, message: str) -> None:
    json_response(handler, {"ok": False, "error": message}, status=status)


def ensure_participant(conn: sqlite3.Connection, khatma_id: str, user_id: str) -> None:
    conn.execute(
        """
        INSERT OR IGNORE INTO participants (khatma_id, user_id, role, joined_at)
        VALUES (?, ?, 'participant', ?)
        """,
        (khatma_id, user_id, now_iso()),
    )


def khatma_exists(conn: sqlite3.Connection, khatma_id: str) -> bool:
    row = conn.execute("SELECT 1 FROM khatmas WHERE id = ?", (khatma_id,)).fetchone()
    return row is not None


def get_khatma_row(conn: sqlite3.Connection, khatma_id: str) -> sqlite3.Row | None:
    return conn.execute(
        "SELECT * FROM khatmas WHERE id = ?",
        (khatma_id,),
    ).fetchone()


def update_khatma_status(conn: sqlite3.Connection, khatma_id: str) -> None:
    completed_count = conn.execute(
        """
        SELECT COUNT(*)
        FROM juz_status
        WHERE khatma_id = ? AND completed_by IS NOT NULL
        """,
        (khatma_id,),
    ).fetchone()[0]
    new_status = "completed" if completed_count == 30 else "active"
    conn.execute(
        "UPDATE khatmas SET status = ? WHERE id = ?",
        (new_status, khatma_id),
    )


def build_khatma_summary(
    conn: sqlite3.Connection, khatma_id: str, current_user_id: str | None
) -> dict | None:
    khatma = conn.execute(
        """
        SELECT k.*, u.full_name AS owner_name
        FROM khatmas k
        JOIN users u ON u.id = k.owner_id
        WHERE k.id = ?
        """,
        (khatma_id,),
    ).fetchone()
    if khatma is None:
        return None

    participant_count = conn.execute(
        "SELECT COUNT(*) FROM participants WHERE khatma_id = ?",
        (khatma_id,),
    ).fetchone()[0]
    completed_count = conn.execute(
        """
        SELECT COUNT(*)
        FROM juz_status
        WHERE khatma_id = ? AND completed_by IS NOT NULL
        """,
        (khatma_id,),
    ).fetchone()[0]
    my_completed = 0
    joined = False
    if current_user_id:
        my_completed = conn.execute(
            """
            SELECT COUNT(*)
            FROM completion_logs
            WHERE khatma_id = ? AND user_id = ?
            """,
            (khatma_id, current_user_id),
        ).fetchone()[0]
        joined = (
            conn.execute(
                """
                SELECT 1
                FROM participants
                WHERE khatma_id = ? AND user_id = ?
                """,
                (khatma_id, current_user_id),
            ).fetchone()
            is not None
        )

    return {
        "id": khatma["id"],
        "title": khatma["title"],
        "description": khatma["description"] or "",
        "visibility": khatma["visibility"],
        "inviteCode": khatma["invite_code"],
        "status": khatma["status"],
        "createdAt": khatma["created_at"],
        "ownerName": khatma["owner_name"],
        "participantCount": participant_count,
        "completedCount": completed_count,
        "remainingCount": 30 - completed_count,
        "progressPercent": round((completed_count / 30) * 100),
        "myCompletedCount": my_completed,
        "joined": joined,
        "isOwner": current_user_id == khatma["owner_id"] if current_user_id else False,
        "sharePath": f"/khatma/{khatma['id']}",
    }


def build_khatma_detail(
    conn: sqlite3.Connection, khatma_id: str, current_user_id: str | None
) -> dict | None:
    summary = build_khatma_summary(conn, khatma_id, current_user_id)
    if summary is None:
        return None

    participants = []
    participant_rows = conn.execute(
        """
        SELECT
            u.id,
            u.full_name,
            u.email,
            p.role,
            p.joined_at,
            (
                SELECT COUNT(*)
                FROM completion_logs cl
                WHERE cl.khatma_id = p.khatma_id AND cl.user_id = u.id
            ) AS completed_count
        FROM participants p
        JOIN users u ON u.id = p.user_id
        WHERE p.khatma_id = ?
        ORDER BY completed_count DESC, p.joined_at ASC
        """,
        (khatma_id,),
    ).fetchall()
    participant_names = {}
    for row in participant_rows:
        participant_names[row["id"]] = row["full_name"]
        participants.append(
            {
                "id": row["id"],
                "fullName": row["full_name"],
                "email": row["email"],
                "role": row["role"],
                "joinedAt": row["joined_at"],
                "completedCount": row["completed_count"],
            }
        )

    current_user_joined = summary["joined"]
    can_join = current_user_id is not None and not current_user_joined

    juz_rows = conn.execute(
        """
        SELECT *
        FROM juz_status
        WHERE khatma_id = ?
        ORDER BY juz_number ASC
        """,
        (khatma_id,),
    ).fetchall()
    juz_list = []
    for row in juz_rows:
        status = "available"
        if row["completed_by"]:
            status = "completed"
        elif row["claimed_by"]:
            status = "mine" if row["claimed_by"] == current_user_id else "reading"
        juz_list.append(
            {
                "juzNumber": row["juz_number"],
                "status": status,
                "claimedByName": participant_names.get(row["claimed_by"]),
                "completedByName": participant_names.get(row["completed_by"]),
                "claimedAt": row["claimed_at"],
                "completedAt": row["completed_at"],
                "isMine": row["claimed_by"] == current_user_id if current_user_id else False,
            }
        )

    recent_rows = conn.execute(
        """
        SELECT cl.juz_number, cl.completed_at, u.full_name
        FROM completion_logs cl
        JOIN users u ON u.id = cl.user_id
        WHERE cl.khatma_id = ?
        ORDER BY cl.completed_at DESC
        LIMIT 8
        """,
        (khatma_id,),
    ).fetchall()

    return {
        **summary,
        "joined": current_user_joined,
        "canJoin": can_join,
        "participants": participants,
        "juzList": juz_list,
        "recentActivity": [
            {
                "juzNumber": row["juz_number"],
                "completedAt": row["completed_at"],
                "fullName": row["full_name"],
            }
            for row in recent_rows
        ],
    }


def build_dashboard(conn: sqlite3.Connection, user_id: str) -> dict:
    joined_rows = conn.execute(
        """
        SELECT khatma_id
        FROM participants
        WHERE user_id = ?
        ORDER BY joined_at DESC
        """,
        (user_id,),
    ).fetchall()
    my_khatmas = []
    for row in joined_rows:
        summary = build_khatma_summary(conn, row["khatma_id"], user_id)
        if summary:
            my_khatmas.append(summary)

    public_rows = conn.execute(
        """
        SELECT id
        FROM khatmas
        WHERE visibility = 'public'
        ORDER BY created_at DESC
        LIMIT 8
        """
    ).fetchall()
    public_khatmas = []
    for row in public_rows:
        summary = build_khatma_summary(conn, row["id"], user_id)
        if summary and not summary["joined"]:
            public_khatmas.append(summary)

    active_khatmas = sum(1 for khatma in my_khatmas if khatma["status"] == "active")
    completed_khatmas = sum(
        1 for khatma in my_khatmas if khatma["status"] == "completed"
    )
    created_khatmas = conn.execute(
        "SELECT COUNT(*) FROM khatmas WHERE owner_id = ?",
        (user_id,),
    ).fetchone()[0]
    total_completed_juz = conn.execute(
        "SELECT COUNT(*) FROM completion_logs WHERE user_id = ?",
        (user_id,),
    ).fetchone()[0]

    activity_rows = conn.execute(
        """
        SELECT cl.khatma_id, cl.juz_number, cl.completed_at, k.title, u.full_name
        FROM completion_logs cl
        JOIN khatmas k ON k.id = cl.khatma_id
        JOIN users u ON u.id = cl.user_id
        WHERE cl.khatma_id IN (
            SELECT khatma_id
            FROM participants
            WHERE user_id = ?
        )
        ORDER BY cl.completed_at DESC
        LIMIT 8
        """,
        (user_id,),
    ).fetchall()

    return {
        "stats": {
            "activeKhatmas": active_khatmas,
            "completedKhatmas": completed_khatmas,
            "createdKhatmas": created_khatmas,
            "totalCompletedJuz": total_completed_juz,
            "towardNextKhatmaPercent": round(((total_completed_juz % 30) / 30) * 100),
        },
        "myKhatmas": my_khatmas,
        "publicKhatmas": public_khatmas,
        "recentActivity": [
            {
                "khatmaId": row["khatma_id"],
                "title": row["title"],
                "juzNumber": row["juz_number"],
                "completedAt": row["completed_at"],
                "fullName": row["full_name"],
            }
            for row in activity_rows
        ],
    }


def build_public_khatmas(
    conn: sqlite3.Connection, current_user_id: str | None
) -> list[dict]:
    rows = conn.execute(
        """
        SELECT id
        FROM khatmas
        WHERE visibility = 'public'
        ORDER BY
            CASE WHEN status = 'active' THEN 0 ELSE 1 END,
            created_at DESC
        LIMIT 24
        """
    ).fetchall()
    result = []
    for row in rows:
        summary = build_khatma_summary(conn, row["id"], current_user_id)
        if summary:
            result.append(summary)
    return result


def build_site_stats(conn: sqlite3.Connection) -> dict:
    quran_catalog = fetch_quran_catalog()
    verse_count = sum(int(item["verseCount"]) for item in quran_catalog)
    return {
        "registeredUsers": conn.execute(
            "SELECT COUNT(*) FROM users WHERE is_guest = 0"
        ).fetchone()[0],
        "guestUsers": conn.execute(
            "SELECT COUNT(*) FROM users WHERE is_guest = 1"
        ).fetchone()[0],
        "totalKhatmas": conn.execute(
            "SELECT COUNT(*) FROM khatmas"
        ).fetchone()[0],
        "publicKhatmas": conn.execute(
            "SELECT COUNT(*) FROM khatmas WHERE visibility = 'public'"
        ).fetchone()[0],
        "activeKhatmas": conn.execute(
            "SELECT COUNT(*) FROM khatmas WHERE status = 'active'"
        ).fetchone()[0],
        "completedKhatmas": conn.execute(
            "SELECT COUNT(*) FROM khatmas WHERE status = 'completed'"
        ).fetchone()[0],
        "participantRecords": conn.execute(
            "SELECT COUNT(*) FROM participants"
        ).fetchone()[0],
        "completedJuz": conn.execute(
            "SELECT COUNT(*) FROM completion_logs"
        ).fetchone()[0],
        "surahCount": len(quran_catalog),
        "verseCount": verse_count,
    }


def fetch_juz_payload(juz_number: int) -> dict:
    if not 1 <= juz_number <= 30:
        raise AppError(404, "رقم الجزء غير صالح.")

    cache_path = CACHE_DIR / f"juz_{juz_number}.json"
    if cache_path.exists():
        with cache_path.open("r", encoding="utf-8") as handle:
            return json.load(handle)

    request_url = QURAN_ENDPOINT.format(juz=juz_number)
    try:
        with urllib.request.urlopen(request_url, timeout=20) as response:
            raw = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise AppError(
            503,
            "تعذر تحميل نص الجزء حالياً. تأكد من اتصال الإنترنت ثم حاول مرة أخرى.",
        ) from exc

    data = raw.get("data", {})
    ayahs = data.get("ayahs", [])
    surah_buckets: dict[int, dict] = {}
    for ayah in ayahs:
        surah = ayah.get("surah", {})
        surah_number = surah.get("number")
        if surah_number is None:
            continue
        bucket = surah_buckets.setdefault(
            surah_number,
            {
                "surahNumber": surah_number,
                "surahName": surah.get("name", ""),
                "englishName": surah.get("englishName", ""),
                "ayahs": [],
            },
        )
        bucket["ayahs"].append(
            {
                "numberInSurah": ayah.get("numberInSurah"),
                "text": ayah.get("text", ""),
                "page": ayah.get("page"),
            }
        )

    payload = {
        "juzNumber": juz_number,
        "verseCount": len(ayahs),
        "sections": list(surah_buckets.values()),
    }
    with cache_path.open("w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
    return payload


def build_quran_cache() -> tuple[dict[int, dict], list[dict]]:
    global QURAN_SURAH_CACHE, QURAN_CATALOG_CACHE

    if QURAN_SURAH_CACHE is not None and QURAN_CATALOG_CACHE is not None:
        return QURAN_SURAH_CACHE, QURAN_CATALOG_CACHE

    surah_map: dict[int, dict] = {}
    seen_ayahs: dict[int, set[int]] = {}

    for juz_number in range(1, 31):
        payload = fetch_juz_payload(juz_number)
        for section in payload["sections"]:
            surah_number = int(section["surahNumber"])
            bucket = surah_map.setdefault(
                surah_number,
                {
                    "surahNumber": surah_number,
                    "surahName": str(section.get("surahName") or f"سورة {surah_number}"),
                    "englishName": str(section.get("englishName") or ""),
                    "ayahs": [],
                    "juzNumbers": set(),
                },
            )
            bucket["juzNumbers"].add(juz_number)
            seen = seen_ayahs.setdefault(surah_number, set())
            for ayah in section.get("ayahs", []):
                number_in_surah = int(ayah.get("numberInSurah") or 0)
                if not number_in_surah or number_in_surah in seen:
                    continue
                seen.add(number_in_surah)
                bucket["ayahs"].append(
                    {
                        "numberInSurah": number_in_surah,
                        "text": str(ayah.get("text") or "").lstrip("\ufeff"),
                        "page": ayah.get("page"),
                    }
                )

    normalized_surahs: dict[int, dict] = {}
    catalog: list[dict] = []
    for surah_number in sorted(surah_map):
        bucket = surah_map[surah_number]
        bucket["ayahs"].sort(key=lambda item: item["numberInSurah"])
        juz_numbers = sorted(bucket["juzNumbers"])
        surah_payload = {
            "surahNumber": surah_number,
            "surahName": bucket["surahName"],
            "englishName": bucket["englishName"],
            "verseCount": len(bucket["ayahs"]),
            "firstJuz": juz_numbers[0],
            "lastJuz": juz_numbers[-1],
            "ayahs": bucket["ayahs"],
        }
        normalized_surahs[surah_number] = surah_payload
        catalog.append(
            {
                "surahNumber": surah_payload["surahNumber"],
                "surahName": surah_payload["surahName"],
                "englishName": surah_payload["englishName"],
                "verseCount": surah_payload["verseCount"],
                "firstJuz": surah_payload["firstJuz"],
                "lastJuz": surah_payload["lastJuz"],
            }
        )

    QURAN_SURAH_CACHE = normalized_surahs
    QURAN_CATALOG_CACHE = catalog
    return normalized_surahs, catalog


def fetch_quran_catalog() -> list[dict]:
    _, catalog = build_quran_cache()
    return catalog


def fetch_surah_payload(surah_number: int) -> dict:
    if not 1 <= surah_number <= 114:
        raise AppError(404, "رقم السورة غير صالح.")
    surah_map, _ = build_quran_cache()
    payload = surah_map.get(surah_number)
    if payload is None:
        raise AppError(404, "السورة المطلوبة غير متوفرة حالياً.")
    return payload


def redirect_response(
    handler: BaseHTTPRequestHandler,
    location: str,
    headers: dict[str, str] | None = None,
) -> None:
    handler.send_response(302)
    handler.send_header("Location", location)
    for key, value in (headers or {}).items():
        handler.send_header(key, value)
    handler.end_headers()


def build_oauth_start_url(provider: str, state_token: str) -> str:
    if provider == "google":
        if not (GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET):
            raise AppError(503, "تسجيل الدخول عبر Google غير مهيأ بعد.")
        return (
            "https://accounts.google.com/o/oauth2/v2/auth?"
            + urlencode(
                {
                    "client_id": GOOGLE_CLIENT_ID,
                    "redirect_uri": oauth_redirect_uri("google"),
                    "response_type": "code",
                    "scope": "openid email profile",
                    "prompt": "select_account",
                    "state": state_token,
                }
            )
        )

    if provider == "facebook":
        if not (FACEBOOK_APP_ID and FACEBOOK_APP_SECRET):
            raise AppError(503, "تسجيل الدخول عبر Facebook غير مهيأ بعد.")
        return (
            "https://www.facebook.com/dialog/oauth?"
            + urlencode(
                {
                    "client_id": FACEBOOK_APP_ID,
                    "redirect_uri": oauth_redirect_uri("facebook"),
                    "state": state_token,
                    "scope": "email,public_profile",
                    "response_type": "code",
                }
            )
        )

    raise AppError(404, "مزود تسجيل الدخول غير معروف.")


def fetch_oauth_profile(provider: str, code: str) -> tuple[str, str, str]:
    if provider == "google":
        token_payload = http_json_request(
            "https://oauth2.googleapis.com/token",
            method="POST",
            data={
                "code": code,
                "client_id": GOOGLE_CLIENT_ID,
                "client_secret": GOOGLE_CLIENT_SECRET,
                "redirect_uri": oauth_redirect_uri("google"),
                "grant_type": "authorization_code",
            },
        )
        access_token = token_payload.get("access_token")
        if not access_token:
            raise AppError(502, "تعذر إكمال تسجيل الدخول عبر Google.")
        profile = http_json_request(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        return (
            str(profile.get("sub", "")),
            str(profile.get("name") or profile.get("email") or "Google User"),
            str(profile.get("email") or ""),
        )

    if provider == "facebook":
        token_payload = http_json_request(
            "https://graph.facebook.com/oauth/access_token",
            method="GET",
            data={
                "client_id": FACEBOOK_APP_ID,
                "client_secret": FACEBOOK_APP_SECRET,
                "redirect_uri": oauth_redirect_uri("facebook"),
                "code": code,
            },
        )
        access_token = token_payload.get("access_token")
        if not access_token:
            raise AppError(502, "تعذر إكمال تسجيل الدخول عبر Facebook.")
        profile = http_json_request(
            "https://graph.facebook.com/me",
            method="GET",
            data={
                "fields": "id,name,email",
                "access_token": access_token,
            },
        )
        provider_user_id = str(profile.get("id", ""))
        return (
            provider_user_id,
            str(profile.get("name") or "Facebook User"),
            str(profile.get("email") or make_oauth_email("facebook", provider_user_id)),
        )

    raise AppError(404, "مزود تسجيل الدخول غير معروف.")


class KhatmaHandler(BaseHTTPRequestHandler):
    server_version = "KhatmaQuran/1.0"

    def do_GET(self) -> None:  # noqa: N802
        self.handle_request("GET")

    def do_HEAD(self) -> None:  # noqa: N802
        self.handle_request("HEAD")

    def do_POST(self) -> None:  # noqa: N802
        self.handle_request("POST")

    def handle_request(self, method: str) -> None:
        effective_method = "GET" if method == "HEAD" else method
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        is_oauth_path = path.startswith("/auth/")
        try:
            cleanup_ephemeral_state()
            if is_oauth_path:
                self.handle_oauth(effective_method, path, parsed.query)
                return
            if path.startswith("/api/"):
                self.handle_api(effective_method, path)
                return
            self.serve_frontend(path)
        except AppError as exc:
            if is_oauth_path:
                redirect_response(
                    self,
                    f"/?{urlencode({'oauth_error': exc.message})}",
                )
                return
            error_response(self, exc.status, exc.message)
        except Exception:
            if is_oauth_path:
                redirect_response(
                    self,
                    "/?oauth_error=unexpected",
                )
                return
            error_response(self, 500, "حدث خطأ غير متوقع داخل الخادم.")

    def handle_oauth(self, method: str, path: str, raw_query: str) -> None:
        if method != "GET":
            raise AppError(405, "هذا المسار لا يدعم هذه الطريقة.")

        parts = [segment for segment in path.split("/") if segment]
        if len(parts) != 3:
            raise AppError(404, "مسار تسجيل الدخول غير موجود.")
        _, provider, action = parts
        if action == "start":
            query = parse_qs(raw_query)
            next_path = str(query.get("next", ["/"])[0] or "/")
            state_token = secrets.token_urlsafe(24)
            OAUTH_STATES[state_token] = {
                "provider": provider,
                "next_path": next_path if next_path.startswith("/") else "/",
                "expires_at": datetime.now(timezone.utc) + timedelta(minutes=10),
            }
            redirect_response(self, build_oauth_start_url(provider, state_token))
            return

        if action == "callback":
            query = parse_qs(raw_query)
            state_token = str(query.get("state", [""])[0])
            code = str(query.get("code", [""])[0])
            error_code = str(query.get("error", [""])[0])
            if error_code:
                redirect_response(self, "/?oauth_error=cancelled")
                return
            oauth_state = OAUTH_STATES.pop(state_token, None)
            if oauth_state is None or oauth_state["provider"] != provider:
                raise AppError(400, "جلسة تسجيل الدخول الخارجي غير صالحة أو منتهية.")
            if not code:
                raise AppError(400, "لم يصل رمز التفويض من مزود تسجيل الدخول.")

            conn = db_connection()
            try:
                provider_user_id, full_name, email = fetch_oauth_profile(provider, code)
                user = upsert_oauth_user(
                    conn,
                    provider,
                    provider_user_id,
                    full_name,
                    email=email,
                )
                token = create_session(conn, user["id"])
                conn.commit()
            finally:
                conn.close()

            redirect_response(
                self,
                oauth_state["next_path"],
                headers={"Set-Cookie": session_cookie_value(token)},
            )
            return

        raise AppError(404, "مسار تسجيل الدخول غير موجود.")

    def serve_frontend(self, path: str) -> None:
        if path.startswith("/static/"):
            relative = path.removeprefix("/static/")
            file_path = (STATIC_DIR / relative).resolve()
            try:
                file_path.relative_to(STATIC_DIR.resolve())
            except ValueError as exc:
                raise AppError(403, "المسار المطلوب غير مسموح.") from exc
            if not file_path.exists() or not file_path.is_file():
                raise AppError(404, "الملف المطلوب غير موجود.")
            content = file_path.read_bytes()
            mime_type, _ = mimetypes.guess_type(str(file_path))
            if mime_type is None:
                mime_type = "application/octet-stream"
            if mime_type.startswith("text/") or mime_type == "application/javascript":
                mime_type = f"{mime_type}; charset=utf-8"
            self.send_response(200)
            self.send_header("Content-Type", mime_type)
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(content)
            return

        index_path = STATIC_DIR / "index.html"
        content = index_path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(content)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(content)

    def handle_api(self, method: str, path: str) -> None:
        conn = db_connection()
        try:
            if path == "/api/auth/me" and method == "GET":
                user = get_current_user(conn, self)
                json_response(self, {"ok": True, "user": serialize_user(user)})
                return

            if path == "/api/auth/providers" and method == "GET":
                json_response(
                    self,
                    {"ok": True, "providers": provider_settings()},
                )
                return

            if path == "/api/site-stats" and method == "GET":
                json_response(self, {"ok": True, "stats": build_site_stats(conn)})
                return

            if path == "/api/auth/register" and method == "POST":
                payload = parse_json_body(self)
                full_name = str(payload.get("fullName", "")).strip()
                email = str(payload.get("email", "")).strip().lower()
                password = str(payload.get("password", ""))
                if len(full_name) < 2:
                    raise AppError(400, "الاسم يجب أن يكون حرفين على الأقل.")
                if "@" not in email or "." not in email:
                    raise AppError(400, "يرجى إدخال بريد إلكتروني صحيح.")
                validate_password_strength(password)

                user_id = new_id("user")
                created_at = now_iso()
                try:
                    conn.execute(
                        """
                        INSERT INTO users (id, full_name, email, password_hash, created_at)
                        VALUES (?, ?, ?, ?, ?)
                        """,
                        (
                            user_id,
                            full_name,
                            email,
                            hash_password(password),
                            created_at,
                        ),
                    )
                    token = create_session(conn, user_id)
                    conn.commit()
                except sqlite3.IntegrityError as exc:
                    raise AppError(409, "هذا البريد مستخدم بالفعل.") from exc

                user = conn.execute(
                    "SELECT * FROM users WHERE id = ?",
                    (user_id,),
                ).fetchone()
                json_response(
                    self,
                    {"ok": True, "user": serialize_user(user)},
                    headers={"Set-Cookie": session_cookie_value(token)},
                )
                return

            if path == "/api/auth/login" and method == "POST":
                payload = parse_json_body(self)
                email = str(payload.get("email", "")).strip().lower()
                password = str(payload.get("password", ""))
                row = conn.execute(
                    "SELECT * FROM users WHERE email = ?",
                    (email,),
                ).fetchone()
                if row is None or not verify_password(password, row["password_hash"]):
                    raise AppError(401, "بيانات الدخول غير صحيحة.")

                token = create_session(conn, row["id"])
                conn.commit()
                json_response(
                    self,
                    {"ok": True, "user": serialize_user(row)},
                    headers={"Set-Cookie": session_cookie_value(token)},
                )
                return

            if path == "/api/auth/logout" and method == "POST":
                token = get_session_token(self)
                if token:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                    conn.commit()
                json_response(
                    self,
                    {"ok": True},
                    headers={"Set-Cookie": cleared_cookie_value()},
                )
                return

            if path == "/api/auth/phone/request" and method == "POST":
                payload = parse_json_body(self)
                phone_number = str(payload.get("phoneNumber", "")).strip()
                channel = str(payload.get("channel", "sms")).strip()
                challenge = issue_phone_challenge(phone_number, channel)
                json_response(self, {"ok": True, **challenge})
                return

            if path == "/api/auth/phone/verify" and method == "POST":
                payload = parse_json_body(self)
                full_name = str(payload.get("fullName", "")).strip()
                phone_number = str(payload.get("phoneNumber", "")).strip()
                code = str(payload.get("code", "")).strip()
                channel = str(payload.get("channel", "sms")).strip()
                if len(code) < 4:
                    raise AppError(400, "أدخل رمز التحقق المرسل إلى هاتفك.")
                normalized_phone = verify_phone_challenge(phone_number, code, channel)
                user = upsert_oauth_user(
                    conn,
                    "phone",
                    normalized_phone,
                    full_name or normalized_phone,
                    email=make_oauth_email("phone", normalized_phone),
                )
                token = create_session(conn, user["id"])
                conn.commit()
                json_response(
                    self,
                    {"ok": True, "user": serialize_user(user)},
                    headers={"Set-Cookie": session_cookie_value(token)},
                )
                return

            if path == "/api/dashboard" and method == "GET":
                user = require_registered_user(conn, self)
                dashboard = build_dashboard(conn, user["id"])
                json_response(self, {"ok": True, "dashboard": dashboard})
                return

            if path == "/api/khatmas/public" and method == "GET":
                current_user = get_current_user(conn, self)
                current_user_id = (
                    current_user["id"]
                    if current_user is not None and not is_guest_user(current_user)
                    else None
                )
                json_response(
                    self,
                    {
                        "ok": True,
                        "khatmas": build_public_khatmas(conn, current_user_id),
                    },
                )
                return

            if path == "/api/quran/catalog" and method == "GET":
                json_response(self, {"ok": True, "surahs": fetch_quran_catalog()})
                return

            if path.startswith("/api/quran/surah/") and method == "GET":
                try:
                    surah_number = int(path.split("/")[-1])
                except ValueError as exc:
                    raise AppError(404, "رقم السورة غير صالح.") from exc
                json_response(
                    self,
                    {"ok": True, "surah": fetch_surah_payload(surah_number)},
                )
                return

            if path == "/api/khatmas" and method == "POST":
                user = require_registered_user(conn, self)
                payload = parse_json_body(self)
                title = str(payload.get("title", "")).strip()
                description = str(payload.get("description", "")).strip()
                visibility = str(payload.get("visibility", "public")).strip().lower()
                if len(title) < 3:
                    raise AppError(400, "عنوان الختمة يجب أن يكون 3 أحرف على الأقل.")
                if visibility not in {"public", "private"}:
                    raise AppError(400, "نوع الختمة غير معروف.")

                khatma_id = new_id("khatma")
                created_at = now_iso()
                invite_code = generate_invite_code(conn)
                conn.execute(
                    """
                    INSERT INTO khatmas (
                        id, title, description, visibility, invite_code, owner_id, status, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
                    """,
                    (
                        khatma_id,
                        title,
                        description,
                        visibility,
                        invite_code,
                        user["id"],
                        created_at,
                    ),
                )
                conn.execute(
                    """
                    INSERT INTO participants (khatma_id, user_id, role, joined_at)
                    VALUES (?, ?, 'owner', ?)
                    """,
                    (khatma_id, user["id"], created_at),
                )
                conn.executemany(
                    """
                    INSERT INTO juz_status (khatma_id, juz_number)
                    VALUES (?, ?)
                    """,
                    [(khatma_id, juz_number) for juz_number in range(1, 31)],
                )
                conn.commit()

                detail = build_khatma_detail(conn, khatma_id, user["id"])
                json_response(self, {"ok": True, "khatma": detail}, status=201)
                return

            if path == "/api/khatmas/join-by-code" and method == "POST":
                payload = parse_json_body(self)
                invite_code = str(payload.get("inviteCode", "")).strip().upper()
                current_user = get_current_user(conn, self)
                khatma = conn.execute(
                    "SELECT id FROM khatmas WHERE invite_code = ?",
                    (invite_code,),
                ).fetchone()
                if khatma is None:
                    raise AppError(404, "رمز الدعوة غير صحيح أو غير موجود.")

                active_user = current_user
                if current_user is not None and not is_guest_user(current_user):
                    ensure_participant(conn, khatma["id"], current_user["id"])
                    conn.commit()
                detail = build_khatma_detail(
                    conn,
                    khatma["id"],
                    active_user["id"] if active_user else None,
                )
                json_response(
                    self,
                    {
                        "ok": True,
                        "khatma": detail,
                        "sharePath": detail["sharePath"] if detail else None,
                    },
                )
                return

            if path.startswith("/api/juz/") and method == "GET":
                try:
                    juz_number = int(path.split("/")[-1])
                except ValueError as exc:
                    raise AppError(404, "رقم الجزء غير صالح.") from exc
                payload = fetch_juz_payload(juz_number)
                json_response(self, {"ok": True, "juz": payload})
                return

            if path.startswith("/api/khatmas/"):
                segments = [segment for segment in path.split("/") if segment]
                if len(segments) >= 3:
                    khatma_id = segments[2]
                    current_user = get_current_user(conn, self)
                    current_user_id = current_user["id"] if current_user else None

                    if len(segments) == 3 and method == "GET":
                        detail = build_khatma_detail(conn, khatma_id, current_user_id)
                        if detail is None:
                            raise AppError(404, "الختمة غير موجودة.")
                        json_response(self, {"ok": True, "khatma": detail})
                        return

                    if len(segments) == 4 and segments[3] == "join" and method == "POST":
                        user = require_registered_user(conn, self)
                        if not khatma_exists(conn, khatma_id):
                            raise AppError(404, "الختمة غير موجودة.")
                        ensure_participant(conn, khatma_id, user["id"])
                        conn.commit()
                        detail = build_khatma_detail(conn, khatma_id, user["id"])
                        json_response(self, {"ok": True, "khatma": detail})
                        return

                    if len(segments) == 4 and segments[3] == "claim" and method == "POST":
                        payload = parse_json_body(self)
                        try:
                            juz_number = int(payload.get("juzNumber"))
                        except (TypeError, ValueError) as exc:
                            raise AppError(400, "رقم الجزء مطلوب.") from exc
                        if not 1 <= juz_number <= 30:
                            raise AppError(400, "رقم الجزء غير صالح.")
                        khatma = get_khatma_row(conn, khatma_id)
                        if khatma is None:
                            raise AppError(404, "الختمة غير موجودة.")

                        current_user = get_current_user(conn, self)
                        if current_user is not None and is_guest_user(current_user):
                            if khatma["visibility"] != "private":
                                raise AppError(
                                    403,
                                    "المشاركة كضيف مخصصة للختمات الخاصة عبر الرابط فقط.",
                                )
                        set_cookie_header: dict[str, str] | None = None
                        conn.execute("BEGIN IMMEDIATE")
                        user = current_user
                        if user is None:
                            if khatma["visibility"] != "private":
                                conn.rollback()
                                raise AppError(
                                    401,
                                    "المشاركة بدون تسجيل متاحة فقط داخل الختمات الخاصة عبر الرابط.",
                                )
                            guest_name = str(payload.get("guestName", "")).strip()
                            user, guest_token = create_guest_user(conn, guest_name)
                            set_cookie_header = {
                                "Set-Cookie": session_cookie_value(guest_token)
                            }
                        ensure_participant(conn, khatma_id, user["id"])
                        row = conn.execute(
                            """
                            SELECT *
                            FROM juz_status
                            WHERE khatma_id = ? AND juz_number = ?
                            """,
                            (khatma_id, juz_number),
                        ).fetchone()
                        if row is None:
                            conn.rollback()
                            raise AppError(404, "الجزء غير موجود داخل هذه الختمة.")
                        if row["completed_by"] is not None:
                            conn.rollback()
                            raise AppError(409, "هذا الجزء مكتمل بالفعل.")
                        if row["claimed_by"] and row["claimed_by"] != user["id"]:
                            conn.rollback()
                            raise AppError(409, "هذا الجزء محجوز حالياً من مستخدم آخر.")

                        conn.execute(
                            """
                            UPDATE juz_status
                            SET claimed_by = ?, claimed_at = COALESCE(claimed_at, ?)
                            WHERE khatma_id = ? AND juz_number = ?
                            """,
                            (user["id"], now_iso(), khatma_id, juz_number),
                        )
                        conn.commit()
                        detail = build_khatma_detail(conn, khatma_id, user["id"])
                        json_response(
                            self,
                            {"ok": True, "khatma": detail, "user": serialize_user(user)},
                            headers=set_cookie_header,
                        )
                        return

                    if len(segments) == 4 and segments[3] == "complete" and method == "POST":
                        user = require_auth(conn, self)
                        if is_guest_user(user):
                            khatma = get_khatma_row(conn, khatma_id)
                            if khatma is None:
                                raise AppError(404, "الختمة غير موجودة.")
                            if khatma["visibility"] != "private":
                                raise AppError(
                                    403,
                                    "المشاركة كضيف مخصصة للختمات الخاصة عبر الرابط فقط.",
                                )
                        payload = parse_json_body(self)
                        try:
                            juz_number = int(payload.get("juzNumber"))
                        except (TypeError, ValueError) as exc:
                            raise AppError(400, "رقم الجزء مطلوب.") from exc
                        if not 1 <= juz_number <= 30:
                            raise AppError(400, "رقم الجزء غير صالح.")
                        if not khatma_exists(conn, khatma_id):
                            raise AppError(404, "الختمة غير موجودة.")

                        conn.execute("BEGIN IMMEDIATE")
                        ensure_participant(conn, khatma_id, user["id"])
                        row = conn.execute(
                            """
                            SELECT *
                            FROM juz_status
                            WHERE khatma_id = ? AND juz_number = ?
                            """,
                            (khatma_id, juz_number),
                        ).fetchone()
                        if row is None:
                            conn.rollback()
                            raise AppError(404, "الجزء غير موجود داخل هذه الختمة.")
                        if row["completed_by"] is not None:
                            conn.rollback()
                            raise AppError(409, "تم اعتماد هذا الجزء سابقاً.")
                        if row["claimed_by"] != user["id"]:
                            conn.rollback()
                            raise AppError(
                                409,
                                "يجب اختيار الجزء بحسابك أولاً قبل اعتماد إتمامه.",
                            )

                        completed_at = now_iso()
                        conn.execute(
                            """
                            UPDATE juz_status
                            SET
                                claimed_by = ?,
                                claimed_at = COALESCE(claimed_at, ?),
                                completed_by = ?,
                                completed_at = ?
                            WHERE khatma_id = ? AND juz_number = ?
                            """,
                            (
                                user["id"],
                                completed_at,
                                user["id"],
                                completed_at,
                                khatma_id,
                                juz_number,
                            ),
                        )
                        conn.execute(
                            """
                            INSERT INTO completion_logs (
                                id, khatma_id, user_id, juz_number, completed_at
                            )
                            VALUES (?, ?, ?, ?, ?)
                            """,
                            (
                                new_id("done"),
                                khatma_id,
                                user["id"],
                                juz_number,
                                completed_at,
                            ),
                        )
                        update_khatma_status(conn, khatma_id)
                        conn.commit()
                        detail = build_khatma_detail(conn, khatma_id, user["id"])
                        json_response(self, {"ok": True, "khatma": detail})
                        return

            raise AppError(404, "المسار المطلوب غير موجود.")
        finally:
            conn.close()


def run() -> None:
    init_db()
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer((host, port), KhatmaHandler)
    print(f"Running on {APP_BASE_URL} via {host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run()
