"""
UrbanScope - Admin Activity Log Router
Provides read-only, strictly admin-authenticated access to the admin audit trail.
"""

from typing import Optional

from fastapi import APIRouter, Depends, Query

from backend.activity_log import get_activity_logs
from backend.auth import require_admin

router = APIRouter()


@router.get("/api/admin/activity-logs", tags=["Admin"])
def list_admin_activity_logs(
    category: Optional[str] = Query(default=""),
    search: Optional[str] = Query(default=""),
    date_from: Optional[str] = Query(default=""),
    date_to: Optional[str] = Query(default=""),
    today_start: Optional[str] = Query(default=""),
    limit: int = Query(default=250, ge=1, le=1000),
    offset: int = Query(default=0, ge=0),
    admin_user: dict = Depends(require_admin),
):
    """Returns filtered activity log entries and counts for the authenticated administrator."""
    return get_activity_logs(
        category=category or "",
        search=search or "",
        date_from=date_from or "",
        date_to=date_to or "",
        today_start=today_start or "",
        limit=limit,
        offset=offset,
    )
