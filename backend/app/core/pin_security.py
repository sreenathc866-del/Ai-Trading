import hmac
import hashlib
import base64
import json
import time
import logging
from typing import Dict, Tuple, Optional
from app.config import settings

logger = logging.getLogger(__name__)

# In-memory IP tracking for rate limiting & anti brute-force
_LOGIN_ATTEMPTS: Dict[str, Dict[str, float]] = {}

MAX_FAILED_ATTEMPTS = 5
LOCKOUT_DURATION_SECONDS = 900  # 15 minutes lockout
TOKEN_EXPIRE_SECONDS = 7 * 24 * 3600  # 7 days


def _create_crypto_token(payload: dict, secret: str) -> str:
    """
    Creates an industry-standard cryptographically signed HMAC-SHA256 JWT token.
    Uses pure standard library with zero external dependencies.
    """
    header_raw = json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(',', ':')).encode('utf-8')
    header_b64 = base64.urlsafe_b64encode(header_raw).decode('utf-8').rstrip('=')

    body_raw = json.dumps(payload, separators=(',', ':')).encode('utf-8')
    body_b64 = base64.urlsafe_b64encode(body_raw).decode('utf-8').rstrip('=')

    signature_raw = hmac.new(secret.encode('utf-8'), f"{header_b64}.{body_b64}".encode('utf-8'), hashlib.sha256).digest()
    signature_b64 = base64.urlsafe_b64encode(signature_raw).decode('utf-8').rstrip('=')

    return f"{header_b64}.{body_b64}.{signature_b64}"


def _verify_crypto_token(token: str, secret: str) -> Optional[dict]:
    """
    Verifies HMAC-SHA256 signature and expiration timestamp.
    """
    if not token or not isinstance(token, str):
        return None
    parts = token.strip().split('.')
    if len(parts) != 3:
        return None
    header_b64, body_b64, sig_b64 = parts

    # Recompute signature
    expected_raw = hmac.new(secret.encode('utf-8'), f"{header_b64}.{body_b64}".encode('utf-8'), hashlib.sha256).digest()
    expected_sig = base64.urlsafe_b64encode(expected_raw).decode('utf-8').rstrip('=')

    if not hmac.compare_digest(sig_b64, expected_sig):
        return None

    # Decode body
    padded_body = body_b64 + '=' * ((4 - len(body_b64) % 4) % 4)
    try:
        data = json.loads(base64.urlsafe_b64decode(padded_body.encode('utf-8')).decode('utf-8'))
        if data.get("exp", 0) < time.time():
            return None
        return data
    except Exception:
        return None


def verify_terminal_pin(entered_pin: str, client_ip: str) -> Tuple[bool, str, Optional[str]]:
    """
    Verifies entered PIN using constant-time cryptographic comparison.
    Enforces brute-force rate-limiting and lockout.
    Returns: (is_valid, message, optional_jwt_token)
    """
    now = time.time()
    ip_record = _LOGIN_ATTEMPTS.get(client_ip, {"failed_attempts": 0, "locked_until": 0.0})

    # Check if IP is currently locked out
    if ip_record["locked_until"] > now:
        remaining_lock_sec = int(ip_record["locked_until"] - now)
        minutes = remaining_lock_sec // 60
        seconds = remaining_lock_sec % 60
        return False, f"Security lock active. Try again in {minutes}m {seconds}s.", None

    target_pin = getattr(settings, "TERMINAL_PIN", "132003") or "132003"
    secret_key = getattr(settings, "JWT_SECRET", "ai-trading-terminal-secret-key-132003-secure")

    # Constant-time comparison to prevent timing attacks
    is_match = hmac.compare_digest(entered_pin.strip(), target_pin.strip())

    if is_match:
        # Reset failed attempts on success
        _LOGIN_ATTEMPTS[client_ip] = {"failed_attempts": 0, "locked_until": 0.0}
        
        # Issue cryptographically signed token
        payload = {
            "sub": "terminal_owner",
            "role": "admin",
            "iat": int(now),
            "exp": int(now + TOKEN_EXPIRE_SECONDS)
        }
        token = _create_crypto_token(payload, secret_key)
        return True, "Terminal unlocked successfully.", token

    # Failed attempt handling
    failed_attempts = int(ip_record["failed_attempts"]) + 1
    if failed_attempts >= MAX_FAILED_ATTEMPTS:
        locked_until = now + LOCKOUT_DURATION_SECONDS
        _LOGIN_ATTEMPTS[client_ip] = {"failed_attempts": failed_attempts, "locked_until": locked_until}
        return False, "Too many wrong attempts. Terminal locked for 15 minutes to prevent unauthorized access.", None

    remaining_attempts = MAX_FAILED_ATTEMPTS - failed_attempts
    _LOGIN_ATTEMPTS[client_ip] = {"failed_attempts": failed_attempts, "locked_until": 0.0}
    return False, f"Incorrect PIN. {remaining_attempts} attempt{'s' if remaining_attempts > 1 else ''} left before 15m lockout.", None


def verify_session_token(token: str) -> bool:
    """
    Validates cryptographic token signature and expiration.
    """
    secret_key = getattr(settings, "JWT_SECRET", "ai-trading-terminal-secret-key-132003-secure")
    payload = _verify_crypto_token(token, secret_key)
    return payload is not None and payload.get("sub") == "terminal_owner"
