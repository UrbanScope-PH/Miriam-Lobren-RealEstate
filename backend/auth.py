"""
UrbanScope - Authentication & Cryptography Services
Provides secure password hashing (PBKDF2-HMAC-SHA256), JWT token operations,
Google Identity Services (OAuth 2.0) token verification, and Role-Based Access Control (RBAC) helpers.
"""

import os
import json
import hmac
import hashlib
import secrets
import urllib.parse
import urllib.request
import urllib.error
from pathlib import Path
from datetime import datetime, timedelta, timezone
from typing import Optional, Set, Any
# pyrefly: ignore [missing-import]
import jwt
# pyrefly: ignore [missing-import]
from fastapi import Header, Cookie, Depends, HTTPException, status, Request

ROOT_DIR = Path(__file__).resolve().parent.parent
ENV_FILE_PATH = ROOT_DIR / ".env"


def _parse_env_file(env_path: Path = ENV_FILE_PATH) -> dict[str, str]:
    """Parses key=value pairs from a local .env file without external dependencies."""
    values: dict[str, str] = {}
    if not env_path.is_file():
        return values
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
                val = val[1:-1].strip()
            if key:
                values[key] = val
    except OSError:
        pass
    return values


for _env_key, _env_val in _parse_env_file().items():
    if _env_val and _env_key not in os.environ:
        os.environ[_env_key] = _env_val

from backend.security import is_production_mode

# Security settings
def _resolve_jwt_secret() -> str:
    env_secret = os.environ.get("URBANSCOPE_SECRET_KEY", "").strip()
    if len(env_secret) >= 32:
        return env_secret
    if is_production_mode():
        raise RuntimeError("URBANSCOPE_SECRET_KEY (>= 32 chars) must be set in production.")
    dev_secret_file = ROOT_DIR / "backend" / ".urbanscope_dev_secret"
    try:
        if dev_secret_file.is_file():
            stored = dev_secret_file.read_text(encoding="utf-8").strip()
            if len(stored) >= 32:
                return stored
        generated = secrets.token_hex(32)
        dev_secret_file.write_text(generated, encoding="utf-8")
        try:
            os.chmod(dev_secret_file, 0o600)
        except OSError:
            pass
        return generated
    except OSError:
        return secrets.token_hex(32)


SECRET_KEY = _resolve_jwt_secret()
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_DAYS = 7

# Default UrbanScope Google OAuth 2.0 Web Client ID (Google Identity Services)
DEFAULT_GOOGLE_CLIENT_ID = "981770655747-t222jr0ias09rl7aga3302p9am64so43.apps.googleusercontent.com"


def get_google_client_id() -> str:
    """
    Returns the configured Google OAuth 2.0 Client ID from environment variables,
    live .env file, or default UrbanScope client fallback (allowing immediate pickup without restarting).
    """
    client_id = os.environ.get("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        client_id = _parse_env_file(ENV_FILE_PATH).get("GOOGLE_CLIENT_ID", "").strip()
    if not client_id:
        client_id = _parse_env_file(ROOT_DIR / ".env.example").get("GOOGLE_CLIENT_ID", "").strip()
    if client_id.lower().startswith("your_google_client_id") or client_id.lower().startswith("paste_"):
        client_id = ""
    if not client_id:
        client_id = DEFAULT_GOOGLE_CLIENT_ID
    if client_id:
        os.environ["GOOGLE_CLIENT_ID"] = client_id
    return client_id


def _fetch_google_json(url: str, headers: Optional[dict] = None) -> dict:
    """Performs an HTTPS GET request against Google's OAuth2 endpoints and returns parsed JSON."""
    req = urllib.request.Request(url, headers=headers or {"Accept": "application/json"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body)
    except urllib.error.HTTPError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Google authentication token."
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Unable to reach Google authentication servers. Please check your internet connection."
        ) from exc


def verify_google_token(
    credential: Optional[str] = None,
    access_token: Optional[str] = None
) -> dict:
    """
    Verifies a Google ID Token (credential) or OAuth2 Access Token against Google's
    official verification endpoints and enforces audience matching against GOOGLE_CLIENT_ID.
    Returns normalized user claims: {google_id, email, full_name, avatar_url}.
    """
    client_id = get_google_client_id()
    if not client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured on the server. Add GOOGLE_CLIENT_ID to your .env file."
        )

    if credential and credential.strip():
        encoded = urllib.parse.quote(credential.strip(), safe="")
        info = _fetch_google_json(f"https://oauth2.googleapis.com/tokeninfo?id_token={encoded}")

        issuer = info.get("iss", "")
        if issuer not in ("accounts.google.com", "https://accounts.google.com"):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google token issuer.")

        aud = info.get("aud", "")
        if aud != client_id:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google token client ID mismatch.")

        email = (info.get("email") or "").strip().lower()
        email_verified = str(info.get("email_verified", "")).lower() == "true"
        google_sub = (info.get("sub") or "").strip()
        if not email or not email_verified or not google_sub:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google account email is missing or not verified."
            )

        fallback_name = email.split("@")[0].replace(".", " ").replace("_", " ").title()
        full_name = (info.get("name") or fallback_name).strip()
        avatar_url = (info.get("picture") or "").strip()

        return {
            "google_id": google_sub,
            "email": email,
            "full_name": full_name,
            "avatar_url": avatar_url
        }

    if access_token and access_token.strip():
        clean_token = access_token.strip()
        encoded = urllib.parse.quote(clean_token, safe="")

        # 1. Verify token audience (aud / azp) belongs to this UrbanScope GOOGLE_CLIENT_ID
        token_info = _fetch_google_json(f"https://oauth2.googleapis.com/tokeninfo?access_token={encoded}")
        aud = token_info.get("aud", "")
        azp = token_info.get("azp", "")
        if client_id not in (aud, azp):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google access token client ID mismatch.")

        # 2. Retrieve verified OpenID profile details (full name, avatar, verified email)
        profile = _fetch_google_json(
            "https://www.googleapis.com/oauth2/v3/userinfo",
            headers={
                "Authorization": f"Bearer {clean_token}",
                "Accept": "application/json"
            }
        )

        email = (profile.get("email") or token_info.get("email") or "").strip().lower()
        email_verified_raw = profile.get("email_verified", token_info.get("email_verified", False))
        email_verified = email_verified_raw is True or str(email_verified_raw).lower() == "true"
        google_sub = (profile.get("sub") or token_info.get("sub") or "").strip()

        if not email or not email_verified or not google_sub:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google account email is missing or not verified."
            )

        fallback_name = email.split("@")[0].replace(".", " ").replace("_", " ").title()
        full_name = (profile.get("name") or fallback_name).strip()
        avatar_url = (profile.get("picture") or "").strip()

        return {
            "google_id": google_sub,
            "email": email,
            "full_name": full_name,
            "avatar_url": avatar_url
        }

    raise HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail="Missing Google credential or access_token."
    )

# Single authorized administrator account and role for RBAC
MAIN_ADMIN_EMAIL = "miriamalobren@gmail.com"

AUTHORIZED_ADMIN_EMAILS: Set[str] = {
    MAIN_ADMIN_EMAIL
}

AUTHORIZED_ADMIN_ROLES: Set[str] = {
    "admin"
}


def hash_password(password: str) -> str:
    """Hashes a password with a cryptographically secure random salt using 600k-round PBKDF2-HMAC-SHA256."""
    salt = secrets.token_hex(16)
    iterations = 600000
    key = hashlib.pbkdf2_hmac(
        'sha256',
        password.encode('utf-8'),
        salt.encode('utf-8'),
        iterations
    )
    return f"pbkdf2_sha256${iterations}${salt}${key.hex()}"


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifies a plain password against stored PBKDF2 hash (no plaintext fallback)."""
    if not plain_password or not hashed_password or not isinstance(hashed_password, str):
        return False
    if '$' not in hashed_password:
        return False
    try:
        if hashed_password.startswith("pbkdf2_sha256$"):
            parts = hashed_password.split('$')
            if len(parts) != 4:
                return False
            iterations = int(parts[1])
            salt, expected_hex = parts[2], parts[3]
            if iterations < 10000 or not salt or not expected_hex:
                return False
            computed_key = hashlib.pbkdf2_hmac(
                'sha256',
                plain_password.encode('utf-8'),
                salt.encode('utf-8'),
                iterations
            )
            return hmac.compare_digest(computed_key.hex(), expected_hex)

        salt, expected_hex = hashed_password.split('$', 1)
        if not salt or not expected_hex:
            return False
        computed_key = hashlib.pbkdf2_hmac(
            'sha256',
            plain_password.encode('utf-8'),
            salt.encode('utf-8'),
            100000
        )
        return hmac.compare_digest(computed_key.hex(), expected_hex)
    except Exception:
        return False


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    """Creates a signed JSON Web Token containing user identity and role."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (expires_delta or timedelta(days=ACCESS_TOKEN_EXPIRE_DAYS))
    to_encode.update({"exp": expire, "iat": datetime.now(timezone.utc)})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt


def decode_access_token(token: str) -> Optional[dict]:
    """Decodes and validates a JSON Web Token."""
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload
    except jwt.PyJWTError:
        return None


def get_current_user_from_request(
    authorization: Any = Header(None),
    access_token: Optional[str] = Cookie(None)
) -> Optional[dict]:
    """
    Extracts and authenticates the user from either the Authorization header
    (Bearer token), the access_token HTTP-only cookie, or directly from a Request object.
    """
    token = None
    fallback_cookie_token = None
    if isinstance(authorization, Request) or hasattr(authorization, "headers"):
        req = authorization
        auth_hdr = req.headers.get("authorization") or req.headers.get("Authorization")
        if auth_hdr and isinstance(auth_hdr, str):
            parts = auth_hdr.split()
            if len(parts) == 2 and parts[0].lower() == "bearer":
                token = parts[1]
        if hasattr(req, "cookies"):
            fallback_cookie_token = (req.cookies.get("access_token") or "").strip() or None
            if not token:
                token = fallback_cookie_token
    else:
        if isinstance(authorization, str) and authorization:
            parts = authorization.split()
            if len(parts) == 2 and parts[0].lower() == "bearer":
                token = parts[1]
        if access_token and isinstance(access_token, str):
            fallback_cookie_token = access_token.strip() or None
            if not token:
                token = fallback_cookie_token

    if not token:
        return None

    payload = decode_access_token(token)
    if not payload and fallback_cookie_token and fallback_cookie_token != token:
        payload = decode_access_token(fallback_cookie_token)
    if not payload:
        return None

    user_id = payload.get("sub") or payload.get("id")
    if not user_id:
        return None

    from backend.database import get_db_connection, row_to_dict
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute(
        "SELECT * FROM users WHERE id = ?",
        (user_id,)
    )
    row = cursor.fetchone()
    conn.close()

    if not row:
        return None

    user_dict = row_to_dict(row)
    if user_dict.get("bio") == "__URBANSCOPE_DELETED__" or user_dict.get("password_hash") == "__DELETED_ACCOUNT__":
        return None

    return user_dict


# Alias for backward compatibility
get_current_user_from_header = get_current_user_from_request


def require_user(user: Optional[dict] = Depends(get_current_user_from_request)) -> dict:
    """Require any authenticated, non-deleted user session."""
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in."
        )
    return user


def require_admin(user: Optional[dict] = Depends(get_current_user_from_request)) -> dict:
    """
    Strict server-side dependency guard: requires an active session whose live DB
    record belongs exclusively to the designated Realty Admin (miriamalobren@gmail.com).
    """
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in."
        )

    if not is_main_admin_email(user.get("email")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Admin access restricted to the authorized administrator."
        )

    return user


AUTHORIZED_SUPERADMIN_EMAILS = {MAIN_ADMIN_EMAIL}


def is_main_admin_email(email: Optional[str]) -> bool:
    """Returns True only for the designated main administrator (miriamalobren@gmail.com)."""
    return (email or "").strip().lower() == MAIN_ADMIN_EMAIL


def require_main_admin(user: Optional[dict] = Depends(get_current_user_from_request)) -> dict:
    """
    Strict server-side RBAC guard: Accounts & Roles management is restricted
    exclusively to the main administrator account (miriamalobren@gmail.com).
    """
    admin_user = require_admin(user)
    if not is_main_admin_email(admin_user.get("email")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Forbidden: Accounts & Roles management is restricted to the main administrator."
        )
    return admin_user


def require_superadmin(user: Optional[dict] = Depends(get_current_user_from_request)) -> dict:
    """
    Delegates RBAC governance endpoints exclusively to the main administrator.
    """
    return require_main_admin(user)
