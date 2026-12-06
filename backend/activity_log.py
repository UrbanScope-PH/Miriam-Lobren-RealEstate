"""
UrbanScope - Admin Activity Log Helper & Query Service
Records non-sensitive audit history for Realty Administrator actions in SQLite.
"""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from backend.database import get_db_connection, row_to_dict

MAIN_ADMIN_EMAIL = "miriamalobren@gmail.com"
ALLOWED_ACTIVITY_CATEGORIES = ("properties", "inquiries", "accounts", "profile", "auth", "general")
_REDACTED_KEY_FRAGMENTS = (
    "password",
    "pass_",
    "pwd",
    "hash",
    "secret",
    "token",
    "credential",
    "otp",
    "cookie",
    "private_key",
)


def extract_client_ip(request: Any) -> str:
    """Best-effort extraction of the caller IP from Starlette/FastAPI Request."""
    if request is None:
        return ""
    try:
        headers = getattr(request, "headers", None)
        if headers:
            forwarded = str(headers.get("x-forwarded-for") or "").strip()
            if forwarded:
                return forwarded.split(",")[0].strip()[:64]
            real_ip = str(headers.get("x-real-ip") or "").strip()
            if real_ip:
                return real_ip[:64]
        client = getattr(request, "client", None)
        if client and getattr(client, "host", None):
            return str(client.host).strip()[:64]
    except Exception:
        pass
    return ""


def _sanitize_detail_value(key: str, val: Any, depth: int = 0) -> Any:
    if depth > 4:
        return None
    key_lower = str(key or "").lower()
    if any(frag in key_lower for frag in _REDACTED_KEY_FRAGMENTS):
        return "[redacted]"
    if val is None or isinstance(val, (bool, int, float)):
        return val
    if isinstance(val, str):
        stripped = val.strip()
        if stripped.startswith("data:image/"):
            return "[uploaded image]"
        if len(stripped) > 400:
            return f"{stripped[:397]}..."
        return stripped
    if isinstance(val, (list, tuple)):
        return [_sanitize_detail_value("", item, depth + 1) for item in list(val)[:20]]
    if isinstance(val, dict):
        cleaned: dict[str, Any] = {}
        for k, v in list(val.items())[:40]:
            cleaned[str(k)] = _sanitize_detail_value(str(k), v, depth + 1)
        return cleaned
    return str(val)[:400]


def redact_activity_details(details: Optional[dict[str, Any]]) -> str:
    """Returns a compact, redacted JSON string safe for persistent audit storage."""
    if not details or not isinstance(details, dict):
        return "{}"
    sanitized = _sanitize_detail_value("", details, 0)
    try:
        return json.dumps(sanitized, ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        return "{}"


def _fmt_price(val: Any) -> str:
    try:
        num = float(val or 0)
        return f"₱{num:,.0f}" if num.is_integer() else f"₱{num:,.2f}"
    except (TypeError, ValueError):
        return str(val or "")


def build_property_changes(before: Optional[dict[str, Any]], after: Optional[dict[str, Any]]) -> list[dict[str, Any]]:
    """Computes human-readable field diffs for property updates (omitting unchanged values)."""
    if not isinstance(before, dict) or not isinstance(after, dict):
        return []
    tracked_fields = [
        ("title", "Title", "text"),
        ("status", "Status", "text"),
        ("price", "Price", "price"),
        ("property_type", "Type", "text"),
        ("location", "Location", "text"),
        ("subdivision_name", "Subdivision", "text"),
        ("city", "City", "text"),
        ("province", "Province", "text"),
        ("title_status", "Title Status", "text"),
        ("bedrooms", "Bedrooms", "num"),
        ("bathrooms", "Bathrooms", "num"),
        ("lot_area", "Lot Area (sqm)", "num"),
        ("floor_area", "Floor Area (sqm)", "num"),
        ("carports", "Carports", "num"),
        ("storeys", "Storeys", "num"),
        ("utilities", "Utilities", "text"),
        ("amenities", "Amenities", "text"),
        ("description", "Description", "longtext"),
        ("image_url", "Cover Image", "media"),
    ]
    changes: list[dict[str, Any]] = []
    for field, label, kind in tracked_fields:
        old_val = before.get(field)
        new_val = after.get(field)
        if kind == "price":
            try:
                old_num = float(old_val or 0)
                new_num = float(new_val or 0)
                if abs(old_num - new_num) < 0.01:
                    continue
                changes.append({"field": field, "label": label, "from": _fmt_price(old_num), "to": _fmt_price(new_num)})
            except (TypeError, ValueError):
                continue
        elif kind == "num":
            try:
                old_num = float(old_val or 0)
                new_num = float(new_val or 0)
                if abs(old_num - new_num) < 0.001:
                    continue
                changes.append({
                    "field": field,
                    "label": label,
                    "from": int(old_num) if old_num.is_integer() else old_num,
                    "to": int(new_num) if new_num.is_integer() else new_num,
                })
            except (TypeError, ValueError):
                continue
        else:
            old_str = str(old_val or "").strip()
            new_str = str(new_val or "").strip()
            if old_str == new_str:
                continue
            if kind == "media":
                changes.append({"field": field, "label": label, "from": "Updated" if old_str else "None", "to": "New photo"})
            elif kind == "longtext":
                changes.append({"field": field, "label": label, "from": f"{len(old_str)} chars", "to": f"{len(new_str)} chars"})
            else:
                changes.append({
                    "field": field,
                    "label": label,
                    "from": old_str or "—",
                    "to": new_str or "—",
                })
    return changes


def record_admin_activity(
    *,
    actor_id: Any = None,
    actor_email: str = "",
    actor_name: str = "",
    category: str = "general",
    action: str,
    action_label: str = "",
    target_type: str = "",
    target_id: Any = "",
    target_label: str = "",
    summary: str = "",
    details: Optional[dict[str, Any]] = None,
    ip_address: str = "",
) -> bool:
    """
    Best-effort persistent write to SQLite `admin_activity_logs`.
    Never raises exceptions so callers remain resilient if audit logging fails.
    """
    if not action:
        return False
    conn: Optional[sqlite3.Connection] = None
    try:
        clean_category = str(category or "general").strip().lower()
        if clean_category not in ALLOWED_ACTIVITY_CATEGORIES:
            clean_category = "general"

        clean_email = str(actor_email or MAIN_ADMIN_EMAIL).strip().lower()
        clean_name = str(actor_name or "").strip()
        if not clean_name:
            clean_name = "Miriam Lobren" if clean_email == MAIN_ADMIN_EMAIL else (clean_email or "Administrator")

        numeric_actor_id: Optional[int] = None
        if actor_id is not None and str(actor_id).strip().isdigit():
            numeric_actor_id = int(str(actor_id).strip())

        created_at_iso = datetime.now(timezone.utc).isoformat()
        details_str = redact_activity_details(details)

        conn = get_db_connection()
        cursor = conn.cursor()
        if str(action).strip() == "admin_logout":
            cursor.execute(
                """
                SELECT created_at FROM admin_activity_logs
                WHERE action = 'admin_logout' AND LOWER(actor_email) = ?
                ORDER BY id DESC LIMIT 1
                """,
                (clean_email,),
            )
            last_row = cursor.fetchone()
            if last_row and last_row["created_at"]:
                last_dt = _parse_utc_datetime(last_row["created_at"])
                if last_dt and (datetime.now(timezone.utc) - last_dt).total_seconds() < 10:
                    return True
        cursor.execute(
            """
            INSERT INTO admin_activity_logs (
                actor_id, actor_email, actor_name, category, action, action_label,
                target_type, target_id, target_label, summary, details_json, ip_address, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                numeric_actor_id,
                clean_email,
                clean_name[:120],
                clean_category,
                str(action).strip()[:80],
                str(action_label or action).strip()[:120],
                str(target_type or "").strip()[:60],
                "" if target_id is None else str(target_id).strip()[:120],
                str(target_label or "").strip()[:200],
                str(summary or "").strip()[:600],
                details_str,
                str(ip_address or "").strip()[:64],
                created_at_iso,
            ),
        )
        conn.commit()
        return True
    except Exception:
        return False
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


def _parse_utc_datetime(raw: Any) -> Optional[datetime]:
    if not raw:
        return None
    text = str(raw).strip()
    if not text:
        return None
    if len(text) == 10 and text[4] == "-" and text[7] == "-":
        try:
            dt = datetime.strptime(text, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            return dt
        except ValueError:
            return None
    try:
        normalized = text.replace("Z", "+00:00")
        if " " in normalized and "T" not in normalized:
            normalized = normalized.replace(" ", "T", 1)
        dt = datetime.fromisoformat(normalized)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return None


def _parse_iso_bound(raw: str, is_end: bool = False) -> Optional[datetime]:
    if not raw:
        return None
    text = raw.strip()
    if len(text) == 10 and text[4] == "-" and text[7] == "-":
        try:
            base = datetime.strptime(text, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            if is_end:
                return base + timedelta(days=1) - timedelta(microseconds=1)
            return base
        except ValueError:
            return None
    return _parse_utc_datetime(text)


def _format_log_row(row: sqlite3.Row) -> dict[str, Any]:
    item = row_to_dict(row)
    raw_details = item.get("details_json") or "{}"
    try:
        parsed = json.loads(raw_details)
        item["details"] = parsed if isinstance(parsed, dict) else {}
    except (TypeError, ValueError):
        item["details"] = {}
    return item


def get_activity_logs(
    *,
    category: str = "",
    search: str = "",
    date_from: str = "",
    date_to: str = "",
    today_start: str = "",
    limit: int = 250,
    offset: int = 0,
) -> dict[str, Any]:
    """Fetches filtered admin activity logs plus summary counts from SQLite."""
    conn = get_db_connection()
    cursor = conn.cursor()
    try:
        cursor.execute(
            """
            SELECT id, actor_id, actor_email, actor_name, category, action, action_label,
                   target_type, target_id, target_label, summary, details_json, ip_address, created_at
            FROM admin_activity_logs
            ORDER BY id DESC
            LIMIT 2500
            """
        )
        rows = [_format_log_row(r) for r in cursor.fetchall()]
    finally:
        conn.close()

    now_utc = datetime.now(timezone.utc)
    today_cutoff = _parse_iso_bound(today_start, is_end=False) or now_utc.replace(hour=0, minute=0, second=0, microsecond=0)
    week_cutoff = today_cutoff - timedelta(days=6)

    by_category: dict[str, int] = {
        "properties": 0,
        "inquiries": 0,
        "accounts": 0,
        "profile": 0,
        "auth": 0,
        "general": 0,
    }
    today_count = 0
    week_count = 0
    for entry in rows:
        cat = str(entry.get("category") or "general").lower()
        by_category[cat] = by_category.get(cat, 0) + 1
        dt = _parse_utc_datetime(entry.get("created_at"))
        if dt:
            if dt >= today_cutoff:
                today_count += 1
            if dt >= week_cutoff:
                week_count += 1

    clean_cat = str(category or "").strip().lower()
    clean_search = str(search or "").strip().lower()
    bound_from = _parse_iso_bound(date_from, is_end=False)
    bound_to = _parse_iso_bound(date_to, is_end=True)

    filtered: list[dict[str, Any]] = []
    for entry in rows:
        if clean_cat and clean_cat != "all":
            if str(entry.get("category") or "").lower() != clean_cat:
                continue
        if bound_from or bound_to:
            dt = _parse_utc_datetime(entry.get("created_at"))
            if not dt:
                continue
            if bound_from and dt < bound_from:
                continue
            if bound_to and dt > bound_to:
                continue
        if clean_search:
            haystack = " ".join([
                str(entry.get("actor_name") or ""),
                str(entry.get("actor_email") or ""),
                str(entry.get("category") or ""),
                str(entry.get("action") or ""),
                str(entry.get("action_label") or ""),
                str(entry.get("target_label") or ""),
                str(entry.get("target_id") or ""),
                str(entry.get("summary") or ""),
                str(entry.get("details_json") or ""),
            ]).lower()
            if clean_search not in haystack:
                continue
        filtered.append(entry)

    safe_limit = max(1, min(int(limit or 250), 1000))
    safe_offset = max(0, int(offset or 0))
    paged = filtered[safe_offset : safe_offset + safe_limit]

    return {
        "success": True,
        "logs": paged,
        "total": len(filtered),
        "all_total": len(rows),
        "stats": {
            "total": len(rows),
            "filtered": len(filtered),
            "today": today_count,
            "week": week_count,
            "by_category": by_category,
        },
    }
