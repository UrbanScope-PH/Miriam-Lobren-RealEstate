"""
UrbanScope - Property Catalog & Admin Listing CRUD Router
"""

import re
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status

from backend.activity_log import build_property_changes, extract_client_ip, record_admin_activity
from backend.auth import require_admin
from backend.database import get_db_connection, row_to_dict
from backend.models import PropertyCreate, PropertyResponse, PropertyUpdate

router = APIRouter()


# ==========================================================
# PROPERTIES ENDPOINTS
# ==========================================================

def _attach_property_gallery(cursor, prop_dict: dict) -> dict:
    """Populates gallery_images on a property dictionary when custom gallery rows exist."""
    pid = prop_dict.get("id")
    if pid is None:
        return prop_dict
    try:
        cursor.execute(
            "SELECT image_url FROM property_images WHERE property_id = ? ORDER BY display_order ASC, id ASC",
            (pid,)
        )
        urls = [row[0] for row in cursor.fetchall() if row and row[0]]
        if urls:
            prop_dict["gallery_images"] = urls
    except Exception:
        pass
    return prop_dict


def _cancel_active_property_inquiries(cursor, property_title: str) -> int:
    """Cancels open inquiries linked to a listing title and notifies their clients."""
    title = str(property_title or "").strip()
    if not title:
        return 0

    cursor.connection.create_function("CASEFOLD", 1, lambda value: str(value or "").strip().casefold())
    escaped_title = title.casefold().replace("!", "!!").replace("%", "!%").replace("_", "!_")
    prefix_pattern = f"specific%property%inquiry%:%{escaped_title}"
    cursor.execute(
        """
        SELECT id, property_title, client_name, client_email
        FROM inquiries
        WHERE (
            CASEFOLD(TRIM(COALESCE(property_title, ''))) = CASEFOLD(?)
            OR CASEFOLD(TRIM(COALESCE(property_title, ''))) LIKE CASEFOLD(?) ESCAPE '!'
        )
          AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('completed', 'closed', 'cancelled', 'canceled')
        """,
        (title, prefix_pattern),
    )
    title_key = title.casefold()
    candidates = [
        row for row in cursor.fetchall()
        if re.sub(r"^specific\s+property\s+inquiry\s*:\s*", "", str(row["property_title"] or ""), flags=re.IGNORECASE).strip().casefold() == title_key
    ]
    cancelled_count = 0

    for inquiry in candidates:
        inquiry_id = inquiry["id"]
        cursor.execute(
            """
            UPDATE inquiries
            SET status = 'Cancelled', cancelled_by = 'admin', updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
              AND LOWER(TRIM(COALESCE(status, ''))) NOT IN ('completed', 'closed', 'cancelled', 'canceled')
            """,
            (inquiry_id,),
        )
        if cursor.rowcount == 0:
            continue

        cancelled_count += 1
        client_email = str(inquiry["client_email"] or "").strip().lower()
        client_name = str(inquiry["client_name"] or "Client").strip() or "Client"
        inquiry_title = str(inquiry["property_title"] or title).strip() or title
        code = f"INQ-2026-{int(inquiry_id):03d}"
        cursor.execute(
            """
            INSERT INTO notifications (
                recipient_role, recipient_email, type, inquiry_id, property_title,
                client_name, title, message, is_read, is_seen
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                "client",
                client_email,
                "cancelled",
                inquiry_id,
                inquiry_title,
                client_name,
                f"Inquiry {code} Cancelled by Admin",
                f'Your inquiry for "{inquiry_title}" was cancelled because the property listing was archived.',
                0,
                0,
            ),
        )

        cursor.execute(
            """
            UPDATE notifications
            SET is_read = 1, is_seen = 1
            WHERE inquiry_id = ? AND recipient_role = 'admin' AND COALESCE(is_read, 0) = 0
            """,
            (inquiry_id,),
        )

    return cancelled_count


@router.get("/api/properties", response_model=List[PropertyResponse], tags=["Properties"])
def list_properties(
    type: Optional[str] = Query(None, description="Filter by property type (e.g. Townhouse, Subdivision)"),
    location: Optional[str] = Query(None, description="Filter by location keyword"),
    search: Optional[str] = Query(None, description="Search keyword in title or location")
):
    """Retrieves properties with optional filtering (Public catalog)."""
    conn = get_db_connection()
    cursor = conn.cursor()

    query = "SELECT * FROM properties WHERE 1=1"
    params = []

    type_val = type.strip() if isinstance(type, str) and type.strip() else None
    loc_val = location.strip() if isinstance(location, str) and location.strip() else None
    search_val = search.strip() if isinstance(search, str) and search.strip() else None

    # Filter by property type
    if type_val and type_val.lower() != "all":
        t_clean = type_val.lower()
        if t_clean in ["villa", "villas"]:
            query += " AND NORMALIZE(property_type) LIKE '%villa%'"
        elif t_clean in ["townhouse", "townhouses"]:
            query += " AND NORMALIZE(property_type) LIKE '%townhouse%'"
        elif t_clean in ["apartment", "apartments", "condo", "condominium", "condominiums"]:
            query += " AND (NORMALIZE(property_type) LIKE '%condominium%' OR NORMALIZE(property_type) LIKE '%apartment%')"
        elif t_clean in ["subdivision", "subdivisions"]:
            query += " AND NORMALIZE(property_type) LIKE '%subdivision%'"
        elif t_clean in ["triplex", "triplexes"]:
            query += " AND NORMALIZE(property_type) LIKE '%triplex%'"
        elif t_clean in ["single attached", "single-attached"]:
            query += " AND NORMALIZE(property_type) LIKE '%single attached%'"
        elif t_clean in ["luxury", "luxury villas"]:
            query += " AND (NORMALIZE(property_type) LIKE '%villa%' OR price >= 5000000)"
        elif t_clean in ["house-lot", "house & lot", "house", "houses"]:
            query += " AND (NORMALIZE(property_type) LIKE '%townhouse%' OR NORMALIZE(property_type) LIKE '%subdivision%' OR NORMALIZE(property_type) LIKE '%single attached%' OR NORMALIZE(property_type) LIKE '%triplex%' OR NORMALIZE(property_type) LIKE '%villa%')"
        else:
            query += " AND NORMALIZE(property_type) LIKE '%' || NORMALIZE(?) || '%'"
            params.append(type_val)

    # Filter by location
    if loc_val and loc_val.lower() != "all":
        query += " AND NORMALIZE(location) LIKE '%' || NORMALIZE(?) || '%'"
        params.append(loc_val)

    # Search keyword across title, location, subdivision, address, city, province, type, description, amenities
    if search_val:
        query += (
            " AND (NORMALIZE(title) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(COALESCE(subdivision_name, '')) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(COALESCE(address, '')) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(COALESCE(city, '')) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(COALESCE(province, '')) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(location) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(property_type) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(description) LIKE '%' || NORMALIZE(?) || '%'"
            " OR NORMALIZE(amenities) LIKE '%' || NORMALIZE(?) || '%')"
        )
        params.extend([search_val] * 9)

    query += " ORDER BY created_at DESC"

    cursor.execute(query, params)
    rows = cursor.fetchall()
    properties = [_attach_property_gallery(cursor, row_to_dict(r)) for r in rows]
    conn.close()

    return properties


@router.get("/api/properties/{property_id}", response_model=PropertyResponse, tags=["Properties"])
def get_property(property_id: int):
    """Retrieves a single property by its ID."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM properties WHERE id = ?", (property_id,))
    row = cursor.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property listing not found")

    prop = _attach_property_gallery(cursor, row_to_dict(row))
    conn.close()
    return prop


@router.post("/api/properties", response_model=PropertyResponse, tags=["Properties"])
def create_property(payload: PropertyCreate, request: Request, admin_user: dict = Depends(require_admin)):
    """Creates a new property listing (strictly admin only)."""
    conn = get_db_connection()
    cursor = conn.cursor()

    gallery_urls = [u for u in (payload.gallery_images or []) if u][:20]
    primary_image_url = gallery_urls[0] if gallery_urls else payload.image_url
    loc_clean = payload.location.strip()
    city_val = (payload.city or "").strip() or (loc_clean.split(",")[0].strip() if "," in loc_clean else loc_clean) or "Cavite"
    province_val = (payload.province or "").strip() or (loc_clean.split(",", 1)[1].strip() if "," in loc_clean else "Cavite") or "Cavite"

    cursor.execute("""
        INSERT INTO properties (
            title, subdivision_name, address, city, province, location, property_type, price,
            bedrooms, bathrooms, lot_area, floor_area, carports, storeys,
            status, title_status, utilities, image_url, description, amenities
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        payload.title.strip(),
        (payload.subdivision_name or "").strip(),
        (payload.address or "").strip(),
        city_val,
        province_val,
        loc_clean,
        payload.property_type.strip(),
        payload.price,
        payload.bedrooms,
        payload.bathrooms,
        payload.lot_area,
        payload.floor_area,
        payload.carports,
        payload.storeys,
        payload.status,
        (payload.title_status or "Clean Title").strip(),
        (payload.utilities or "").strip(),
        primary_image_url,
        payload.description,
        payload.amenities
    ))
    new_id = cursor.lastrowid
    if not gallery_urls and primary_image_url:
        gallery_urls = [primary_image_url]
    for idx, img_url in enumerate(gallery_urls[:20]):
        cursor.execute(
            "INSERT INTO property_images (property_id, image_url, display_order, is_primary) VALUES (?, ?, ?, ?)",
            (new_id, img_url, idx + 1, 1 if idx == 0 else 0)
        )
    conn.commit()

    cursor.execute("SELECT * FROM properties WHERE id = ?", (new_id,))
    new_prop = _attach_property_gallery(cursor, row_to_dict(cursor.fetchone()))
    conn.close()

    price_val = float(new_prop.get("price") or 0)
    price_str = f"₱{price_val:,.0f}" if price_val.is_integer() else f"₱{price_val:,.2f}"
    record_admin_activity(
        actor_id=admin_user.get("id"),
        actor_email=admin_user.get("email", ""),
        actor_name=admin_user.get("full_name", ""),
        category="properties",
        action="property_create",
        action_label="Created Property",
        target_type="property",
        target_id=new_id,
        target_label=new_prop.get("title", ""),
        summary=f"Listed new {new_prop.get('property_type', 'Property')} \"{new_prop.get('title', '')}\" in {new_prop.get('location', '')} ({price_str}, Status: {new_prop.get('status', 'Available')}).",
        details={
            "property_type": new_prop.get("property_type"),
            "location": new_prop.get("location"),
            "price": price_val,
            "status": new_prop.get("status"),
            "gallery_count": len(gallery_urls),
        },
        ip_address=extract_client_ip(request),
    )

    return new_prop


_ALLOWED_PROPERTY_COLUMNS = {
    "title",
    "subdivision_name",
    "address",
    "city",
    "province",
    "location",
    "property_type",
    "price",
    "bedrooms",
    "bathrooms",
    "lot_area",
    "floor_area",
    "carports",
    "storeys",
    "status",
    "title_status",
    "utilities",
    "image_url",
    "description",
    "amenities",
}


@router.put("/api/properties/{property_id}", tags=["Properties"])
def update_property(property_id: int, payload: PropertyUpdate, request: Request, admin_user: dict = Depends(require_admin)):
    """Updates an existing property listing (strictly admin only)."""
    data = payload.model_dump(exclude_unset=True)
    is_archiving = str(data.get("status") or "").strip().lower() == "archived"
    conn = get_db_connection()
    cursor = conn.cursor()
    if is_archiving:
        conn.execute("BEGIN IMMEDIATE")

    cursor.execute("SELECT * FROM properties WHERE id = ?", (property_id,))
    existing = cursor.fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found")

    before_prop = row_to_dict(existing)

    updates = []
    params = []
    has_gallery = "gallery_images" in data and data["gallery_images"] is not None
    gallery_urls = []
    if has_gallery:
        gallery_urls = [u for u in (data.get("gallery_images") or []) if u][:20]
        data["image_url"] = gallery_urls[0] if gallery_urls else "assets/images/property1.jpg"

    for field, val in data.items():
        if field not in _ALLOWED_PROPERTY_COLUMNS:
            continue
        updates.append(f"{field} = ?")
        params.append(val)

    if updates:
        params.append(property_id)
        cursor.execute(f"UPDATE properties SET {', '.join(updates)} WHERE id = ?", params)

    if has_gallery:
        cursor.execute("DELETE FROM property_images WHERE property_id = ?", (property_id,))
        for idx, img_url in enumerate(gallery_urls):
            cursor.execute(
                "INSERT INTO property_images (property_id, image_url, display_order, is_primary) VALUES (?, ?, ?, ?)",
                (property_id, img_url, idx + 1, 1 if idx == 0 else 0)
            )

    cancelled_inquiries_count = 0
    if is_archiving:
        try:
            property_row = row_to_dict(existing)
            cancelled_inquiries_count = _cancel_active_property_inquiries(cursor, property_row.get("title", ""))
        except Exception:
            conn.rollback()
            conn.close()
            raise

    if updates or has_gallery:
        conn.commit()

    cursor.execute("SELECT * FROM properties WHERE id = ?", (property_id,))
    updated = _attach_property_gallery(cursor, row_to_dict(cursor.fetchone()))
    if has_gallery and not gallery_urls:
        updated["gallery_images"] = []
    conn.close()

    if updates or has_gallery:
        changes = build_property_changes(before_prop, updated)
        prev_status = str(before_prop.get("status") or "").strip()
        next_status = str(updated.get("status") or "").strip()
        prop_title = updated.get("title") or before_prop.get("title") or f"Property #{property_id}"

        if is_archiving and prev_status.lower() != "archived":
            act_code = "property_archive"
            act_label = "Archived Property"
            summary = f"Archived property \"{prop_title}\""
            if cancelled_inquiries_count:
                summary += f" (auto-cancelled {cancelled_inquiries_count} active inquiry/ies)"
            summary += "."
        elif prev_status.lower() == "archived" and next_status.lower() != "archived":
            act_code = "property_restore"
            act_label = "Restored Property"
            summary = f"Restored archived property \"{prop_title}\" to {next_status or 'Available'}."
        elif len(changes) == 1 and changes[0]["field"] == "status":
            act_code = "property_status_update"
            act_label = "Updated Property Status"
            summary = f"Changed status of \"{prop_title}\" from {changes[0]['from']} to {changes[0]['to']}."
        else:
            act_code = "property_update"
            act_label = "Updated Property"
            if 1 <= len(changes) <= 2 and not has_gallery:
                changed_desc = ", ".join(f"{c['label']} ({c['from']} -> {c['to']})" for c in changes)
            else:
                changed_labels = [c["label"] for c in changes[:4]]
                if has_gallery and "Cover Image" not in changed_labels:
                    changed_labels.append("Gallery Photos")
                if len(changes) > 4:
                    changed_labels.append(f"+{len(changes) - 4} more")
                changed_desc = ", ".join(changed_labels) if changed_labels else "listing details"
            summary = f"Updated {changed_desc} on \"{prop_title}\"."

        record_admin_activity(
            actor_id=admin_user.get("id"),
            actor_email=admin_user.get("email", ""),
            actor_name=admin_user.get("full_name", ""),
            category="properties",
            action=act_code,
            action_label=act_label,
            target_type="property",
            target_id=property_id,
            target_label=prop_title,
            summary=summary,
            details={
                "changes": changes,
                "gallery_updated": bool(has_gallery),
                "cancelled_inquiries_count": cancelled_inquiries_count,
            },
            ip_address=extract_client_ip(request),
        )

    if is_archiving:
        return {
            "success": True,
            "data": updated,
            "cancelled_inquiries_count": cancelled_inquiries_count,
        }
    return updated


def _archive_or_restore_property(property_id: int, next_status: str):
    conn = get_db_connection()
    try:
        cursor = conn.cursor()
        if next_status == "Archived":
            conn.execute("BEGIN IMMEDIATE")

        cursor.execute("SELECT id, title FROM properties WHERE id = ?", (property_id,))
        property_row = cursor.fetchone()
        if not property_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Property not found")

        cursor.execute("UPDATE properties SET status = ? WHERE id = ?", (next_status, property_id))
        cancelled_inquiries_count = 0
        if next_status == "Archived":
            cancelled_inquiries_count = _cancel_active_property_inquiries(cursor, property_row["title"])
        conn.commit()
        cursor.execute("SELECT * FROM properties WHERE id = ?", (property_id,))
        updated = _attach_property_gallery(cursor, row_to_dict(cursor.fetchone()))
        return updated, cancelled_inquiries_count
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


@router.post("/api/properties/{property_id}/archive", tags=["Properties"])
def archive_property(property_id: int, request: Request, admin_user: dict = Depends(require_admin)):
    """Archives a property listing (hides it from the homepage without deleting it)."""
    updated, cancelled_inquiries_count = _archive_or_restore_property(property_id, "Archived")
    prop_title = updated.get("title") or f"Property #{property_id}"
    summary = f"Archived property \"{prop_title}\""
    if cancelled_inquiries_count:
        summary += f" (auto-cancelled {cancelled_inquiries_count} active inquiry/ies)"
    summary += "."
    record_admin_activity(
        actor_id=admin_user.get("id"),
        actor_email=admin_user.get("email", ""),
        actor_name=admin_user.get("full_name", ""),
        category="properties",
        action="property_archive",
        action_label="Archived Property",
        target_type="property",
        target_id=property_id,
        target_label=prop_title,
        summary=summary,
        details={"cancelled_inquiries_count": cancelled_inquiries_count},
        ip_address=extract_client_ip(request),
    )
    return {
        "success": True,
        "archived": True,
        "message": f"Property #{property_id} archived",
        "data": updated,
        "cancelled_inquiries_count": cancelled_inquiries_count,
    }


@router.post("/api/properties/{property_id}/restore", tags=["Properties"])
def restore_property(property_id: int, request: Request, admin_user: dict = Depends(require_admin)):
    """Restores an archived property listing back to Available status."""
    updated, _cancelled_inquiries_count = _archive_or_restore_property(property_id, "Available")
    prop_title = updated.get("title") or f"Property #{property_id}"
    record_admin_activity(
        actor_id=admin_user.get("id"),
        actor_email=admin_user.get("email", ""),
        actor_name=admin_user.get("full_name", ""),
        category="properties",
        action="property_restore",
        action_label="Restored Property",
        target_type="property",
        target_id=property_id,
        target_label=prop_title,
        summary=f"Restored archived property \"{prop_title}\" to Available status.",
        details={"status": "Available"},
        ip_address=extract_client_ip(request),
    )
    return {"success": True, "archived": False, "message": f"Property #{property_id} restored", "data": updated}


@router.delete("/api/properties/{property_id}", tags=["Properties"])
def delete_property(property_id: int, request: Request, admin_user: dict = Depends(require_admin)):
    """Archives a property listing by ID (non-destructive; no hard deletion)."""
    updated, cancelled_inquiries_count = _archive_or_restore_property(property_id, "Archived")
    prop_title = updated.get("title") or f"Property #{property_id}"
    summary = f"Archived property \"{prop_title}\""
    if cancelled_inquiries_count:
        summary += f" (auto-cancelled {cancelled_inquiries_count} active inquiry/ies)"
    summary += "."
    record_admin_activity(
        actor_id=admin_user.get("id"),
        actor_email=admin_user.get("email", ""),
        actor_name=admin_user.get("full_name", ""),
        category="properties",
        action="property_archive",
        action_label="Archived Property",
        target_type="property",
        target_id=property_id,
        target_label=prop_title,
        summary=summary,
        details={"cancelled_inquiries_count": cancelled_inquiries_count},
        ip_address=extract_client_ip(request),
    )
    return {
        "success": True,
        "archived": True,
        "message": f"Property #{property_id} archived",
        "data": updated,
        "cancelled_inquiries_count": cancelled_inquiries_count,
    }
