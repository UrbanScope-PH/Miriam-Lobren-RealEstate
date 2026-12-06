import crypto from 'node:crypto';
import { buildPropertyChanges, recordAdminActivity } from '../lib/admin-activity.js';
import { parseJsonBody } from '../lib/email-auth.js';
import {
    SUPABASE_URL,
    checkRateLimit,
    escapePostgrestFilterValue,
    getClientIp,
    getServiceRoleKey,
    isStrictSameOrigin,
    jsonWithCookies,
    restUrl,
    sanitizeImageUrl,
    serviceHeaders,
    verifyCsrfIfAuthenticated,
    verifyLiveAdminSession
} from '../lib/server-security.js';

const MAX_PROPERTY_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_PROPERTY_GALLERY_COUNT = 20;
const MAX_DATA_URL_CHARS = Math.ceil((MAX_PROPERTY_IMAGE_BYTES * 4) / 3) + 256;

const ALLOWED_PROPERTY_STATUSES = new Set(['Available', 'Sold', 'Reserved', 'Under Review', 'Pre-Selling', 'Draft', 'Archived']);

function detectBufferImageMime(buf) {
    if (!buf || buf.length < 12) return null;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47
        && buf[4] === 0x0D && buf[5] === 0x0A && buf[6] === 0x1A && buf[7] === 0x0A;
    if (isPng) return { mime: 'image/png', ext: 'png' };
    const isJpeg = buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
    if (isJpeg) return { mime: 'image/jpeg', ext: 'jpg' };
    const isWebp = buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46
        && buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50;
    if (isWebp) return { mime: 'image/webp', ext: 'webp' };
    return null;
}

const CANONICAL_MIDORI_PROPERTY = {
    title: 'Midori Mid-Rise Condo – Zone 1',
    location: 'Zone 1, Buildings 14–21, Dasmariñas, Cavite',
    city: 'Dasmariñas City',
    province: 'Cavite',
    property_type: 'Mid-Rise Condominium',
    price: 3140000.0,
    bedrooms: 2,
    bathrooms: 1,
    lot_area: 0.0,
    floor_area: 50.0,
    carports: 0,
    storeys: 2,
    status: 'Available',
    image_url: 'assets/images/midori-main.webp',
    description: 'Midori Mid-Rise Condo – Zone 1 offers a convenient and comfortable living experience for young professionals, couples, and starting families looking for an affordable home in Dasmariñas, Cavite. Each 50 sqm unit features two bedrooms, a toilet and bath, a living area, a dining and kitchen area, and a patio, with Inner and End unit options.',
    amenities: '2nd Floor Units, Inner & End Unit Types, Living Area, Dining Area, Kitchen Area, Patio, Convenient Access to Public Transportation, Near Dasmariñas Bayan, Close to Schools and Essential Establishments, Accessible to Daily Needs'
};

function validatePropertyFields(raw, { requireAll = false } = {}) {
    const out = {};

    if (requireAll || raw.title !== undefined) {
        const title = String(raw.title || '').trim();
        if (title.length < 2 || title.length > 200) return { error: 'Title must be between 2 and 200 characters.' };
        out.title = title;
    }
    if (requireAll || raw.location !== undefined) {
        const location = String(raw.location || '').trim();
        if (location.length < 2 || location.length > 200) return { error: 'Location must be between 2 and 200 characters.' };
        out.location = location;
    }
    if (requireAll || raw.city !== undefined) {
        const locFallback = String(out.location || raw.location || '').trim();
        const rawCity = String(raw.city || '').trim();
        const derivedCity = (
            rawCity || (locFallback.includes(',') ? locFallback.split(',')[0].trim() : locFallback) || 'Cavite'
        ).trim().slice(0, 100);
        if (derivedCity.length < 1) return { error: 'City must not be empty.' };
        out.city = derivedCity;
    }
    if (requireAll || raw.province !== undefined) {
        const locFallback = String(out.location || raw.location || '').trim();
        const rawProvince = String(raw.province || '').trim();
        const locSecond = locFallback.includes(',') ? locFallback.split(',').slice(1).join(',').trim() : '';
        const derivedProvince = (rawProvince || locSecond || 'Cavite').trim().slice(0, 100) || 'Cavite';
        out.province = derivedProvince;
    }
    if (requireAll || raw.property_type !== undefined) {
        const propType = String(raw.property_type || '').trim();
        if (propType.length < 2 || propType.length > 100) return { error: 'Property type must be between 2 and 100 characters.' };
        out.property_type = propType;
    }
    if (requireAll || raw.price !== undefined) {
        const price = Number(raw.price);
        if (!Number.isFinite(price) || price < 0 || price > 10_000_000_000) return { error: 'Price must be a valid non-negative number.' };
        out.price = price;
    }

    const intBounds = [
        ['bedrooms', 0, 100],
        ['bathrooms', 0, 100],
        ['carports', 0, 50],
        ['storeys', 1, 150]
    ];
    for (const [key, minVal, maxVal] of intBounds) {
        if (raw[key] !== undefined && raw[key] !== null && raw[key] !== '') {
            const val = Number(raw[key]);
            if (!Number.isFinite(val) || val < minVal || val > maxVal) {
                return { error: `Invalid ${key} value.` };
            }
            out[key] = Math.trunc(val);
        }
    }

    for (const areaKey of ['lot_area', 'floor_area']) {
        if (raw[areaKey] !== undefined && raw[areaKey] !== null && raw[areaKey] !== '') {
            const val = Number(raw[areaKey]);
            if (!Number.isFinite(val) || val < 0 || val > 10_000_000) {
                return { error: `Invalid ${areaKey} value.` };
            }
            out[areaKey] = val;
        }
    }

    if (raw.status !== undefined) {
        const st = String(raw.status || '').trim();
        if (!ALLOWED_PROPERTY_STATUSES.has(st)) {
            return { error: 'Invalid property status.' };
        }
        out.status = st;
    } else if (requireAll) {
        out.status = 'Available';
    }

    if (raw.image_url !== undefined) {
        const imgCheck = sanitizeImageUrl(raw.image_url, {
            maxDataUrlBytes: MAX_DATA_URL_CHARS,
            maxDecodedBytes: MAX_PROPERTY_IMAGE_BYTES,
            defaultValue: 'assets/images/property1.jpg'
        });
        if (!imgCheck.ok) return { error: imgCheck.error };
        out.image_url = imgCheck.value;
    } else if (requireAll) {
        out.image_url = 'assets/images/property1.jpg';
    }

    if (raw.subdivision_name !== undefined) {
        out.subdivision_name = String(raw.subdivision_name || '').trim().slice(0, 160);
    }
    if (raw.address !== undefined) {
        out.address = String(raw.address || '').trim().slice(0, 300);
    }
    if (raw.title_status !== undefined) {
        out.title_status = String(raw.title_status || '').trim().slice(0, 100);
    }
    if (raw.utilities !== undefined) {
        out.utilities = String(raw.utilities || '').trim().slice(0, 300);
    }
    if (raw.description !== undefined) {
        out.description = String(raw.description || '').trim().slice(0, 5000);
    }
    if (raw.amenities !== undefined) {
        out.amenities = String(raw.amenities || '').trim().slice(0, 2000);
    }

    const hasGalleryInput = Array.isArray(raw.gallery_images) || Array.isArray(raw.images);
    const rawGallery = Array.isArray(raw.gallery_images)
        ? raw.gallery_images
        : (Array.isArray(raw.images) ? raw.images : null);
    let galleryImages = [];
    if (rawGallery) {
        const seen = new Set();
        for (const candidate of rawGallery.slice(0, MAX_PROPERTY_GALLERY_COUNT)) {
            const check = sanitizeImageUrl(candidate, {
                maxDataUrlBytes: MAX_DATA_URL_CHARS,
                maxDecodedBytes: MAX_PROPERTY_IMAGE_BYTES,
                defaultValue: ''
            });
            if (!check.ok) return { error: check.error };
            if (check.value && !seen.has(check.value)) {
                seen.add(check.value);
                galleryImages.push(check.value);
            }
        }
    }

    if (hasGalleryInput) {
        out.image_url = galleryImages.length > 0 ? galleryImages[0] : 'assets/images/property1.jpg';
    }

    return { fields: out, galleryImages, hasGalleryInput };
}

async function insertPropertySafe(rawFields) {
    const body = { ...rawFields };
    for (let attempt = 0; attempt < 6; attempt++) {
        const r = await fetch(restUrl('properties'), {
            method: 'POST',
            headers: serviceHeaders({ Prefer: 'return=representation' }, true),
            body: JSON.stringify(body)
        });
        if (r.ok) {
            const created = await r.json().catch(() => []);
            return { ok: true, data: Array.isArray(created) ? created[0] : created };
        }
        const errText = await r.text().catch(() => '');
        let errJson = {};
        try { errJson = JSON.parse(errText); } catch (_) {}
        const msg = String(errJson.message || errJson.details || errText || '');
        const pgrstMatch = msg.match(/Could not find the '([a-zA-Z0-9_]+)' column/i) || msg.match(/column "([a-zA-Z0-9_]+)" of relation/i);
        const missingCol = pgrstMatch ? pgrstMatch[1] : null;
        if (missingCol && missingCol in body && !['title', 'location', 'property_type', 'price'].includes(missingCol)) {
            delete body[missingCol];
            continue;
        }
        console.error('[properties/create] Supabase insert failed:', r.status, msg);
        const clientStatus = r.status >= 400 && r.status < 500 ? 400 : 502;
        return {
            ok: false,
            status: clientStatus,
            error: errJson.message || errJson.hint || 'Failed to create property listing.'
        };
    }
    return { ok: false, status: 502, error: 'Failed to create property listing.' };
}

const OPTIONAL_NOTIFICATION_COLS = ['is_seen', 'client_name', 'property_title', 'inquiry_id', 'type', 'recipient_role'];

async function insertNotificationSafe(payload) {
    const candidate = { ...(payload || {}) };
    for (let attempt = 0; attempt < 4; attempt += 1) {
        const response = await fetch(restUrl('notifications'), {
            method: 'POST',
            headers: serviceHeaders({ Prefer: 'return=minimal' }, true),
            body: JSON.stringify(candidate)
        }).catch(() => null);
        if (!response) return false;
        if (response.ok) return true;
        if (response.status !== 400) return false;
        const errorText = await response.text().catch(() => '');
        const missingColumn = errorText.match(/Could not find the ['"]?([a-zA-Z0-9_]+)['"]? column/i)?.[1];
        if (missingColumn && OPTIONAL_NOTIFICATION_COLS.includes(missingColumn) && Object.prototype.hasOwnProperty.call(candidate, missingColumn)) {
            delete candidate[missingColumn];
            continue;
        }
        return false;
    }
    return false;
}

async function fetchPropertyForArchive(id) {
    const response = await fetch(restUrl('properties', { id: `eq.${id}`, select: '*', limit: '1' }), {
        headers: serviceHeaders({}, true)
    }).catch(() => null);
    if (!response || !response.ok) return { ok: false, property: null };
    const rows = await response.json().catch(() => []);
    return { ok: true, property: Array.isArray(rows) ? (rows[0] || null) : null };
}

function normalizeInquiryPropertyTitle(value) {
    return String(value || '').replace(/^specific\s+property\s+inquiry\s*:\s*/i, '').trim().toLowerCase();
}

async function fetchPropertyInquiries(property) {
    const propertyId = String(property?.id || '').trim();
    const title = String(property?.title || '').trim();
    const safeTitle = escapePostgrestFilterValue(title);
    const filters = [`property_id.eq.${propertyId}`];
    if (safeTitle) {
        const looseTitlePattern = safeTitle
            .toLowerCase()
            .split(/\s+/)
            .filter(Boolean)
            .map((word) => word.split('').join('*'))
            .join('*');
        if (looseTitlePattern) filters.push(`property_title.ilike.*${looseTitlePattern}*`);
    }

    const rows = [];
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
        const response = await fetch(restUrl('inquiries', {
            select: 'id,status,property_id,property_title,client_email,client_name',
            or: `(${filters.join(',')})`,
            order: 'id.asc'
        }), {
            headers: serviceHeaders({ Range: `${offset}-${offset + pageSize - 1}` }, true)
        }).catch(() => null);
        if (!response || !response.ok) return { ok: false, rows: [] };
        const page = await response.json().catch(() => []);
        const pageRows = Array.isArray(page) ? page : [];
        rows.push(...pageRows);
        if (pageRows.length < pageSize) break;
    }

    const normalizedTitle = title.toLowerCase();
    return {
        ok: true,
        rows: rows.filter((row) => {
            const matchesId = String(row?.property_id ?? '') === propertyId;
            const matchesTitle = normalizedTitle && normalizeInquiryPropertyTitle(row?.property_title) === normalizedTitle;
            return matchesId || matchesTitle;
        })
    };
}

async function patchInquiryWithCancelledByFallback(id, patchPayload) {
    let response = await fetch(restUrl('inquiries', { id: `eq.${id}` }), {
        method: 'PATCH',
        headers: serviceHeaders({ Prefer: 'return=representation' }, true),
        body: JSON.stringify(patchPayload)
    }).catch(() => null);
    if (response && !response.ok && Object.prototype.hasOwnProperty.call(patchPayload, 'cancelled_by')) {
        const errorText = await response.text().catch(() => '');
        if (/cancelled_by/i.test(errorText)) {
            const { cancelled_by: _ignored, ...fallbackPatch } = patchPayload;
            response = await fetch(restUrl('inquiries', { id: `eq.${id}` }), {
                method: 'PATCH',
                headers: serviceHeaders({ Prefer: 'return=representation' }, true),
                body: JSON.stringify(fallbackPatch)
            }).catch(() => null);
        }
    }
    return response;
}

async function cancelPropertyInquiries(property) {
    const result = await fetchPropertyInquiries(property);
    if (!result.ok) return { ok: false, count: 0 };

    const activeRows = result.rows.filter((row) => {
        const status = String(row?.status || '').trim().toLowerCase();
        return !['completed', 'closed', 'cancelled', 'canceled'].includes(status);
    });
    let count = 0;
    for (const inquiry of activeRows) {
        const inquiryId = String(inquiry.id || '').trim();
        if (!/^\d+$/.test(inquiryId)) continue;
        const response = await patchInquiryWithCancelledByFallback(inquiryId, {
            status: 'Cancelled',
            cancelled_by: 'admin',
            updated_at: new Date().toISOString()
        });
        if (!response || !response.ok) return { ok: false, count };
        const updatedRows = await response.json().catch(() => []);
        const updated = Array.isArray(updatedRows) ? updatedRows[0] : null;
        if (!updated) continue;
        count += 1;

        const clientEmail = String(updated.client_email || inquiry.client_email || '').trim();
        const clientName = String(updated.client_name || inquiry.client_name || 'Client').trim() || 'Client';
        const propertyTitle = String(updated.property_title || inquiry.property_title || property?.title || 'General Inquiry').trim();
        const code = `INQ-2026-${String(inquiryId).padStart(3, '0')}`;
        if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail)) {
            await insertNotificationSafe({
                recipient_role: 'client',
                recipient_email: clientEmail.toLowerCase(),
                type: 'cancelled',
                inquiry_id: Number(inquiryId),
                property_title: propertyTitle,
                client_name: clientName,
                title: `Inquiry ${code} Cancelled by Admin`,
                message: `Your inquiry for "${propertyTitle}" was cancelled because the property listing was archived.`,
                is_read: false,
                is_seen: false
            });
        }
        await fetch(restUrl('notifications', {
            inquiry_id: `eq.${inquiryId}`,
            recipient_role: 'eq.admin',
            is_read: 'eq.false'
        }), {
            method: 'PATCH',
            headers: serviceHeaders({}, true),
            body: JSON.stringify({ is_read: true, is_seen: true })
        }).catch(() => {});
    }
    return { ok: true, count };
}

export default async function handler(req, res) {
    const reqUrl = new URL(req.url, 'https://urbanscope.local');
    const queryAction = String(reqUrl.searchParams.get('action') || '').trim().toLowerCase();

    if (req.method === 'GET') {
        if (queryAction === 'get') {
            const id = String(reqUrl.searchParams.get('id') || '').trim();
            if (!/^\d+$/.test(id)) return jsonWithCookies({ success: false, error: 'Invalid property ID.' }, 400, res);
            const [r, imgRes] = await Promise.all([
                fetch(restUrl('properties', { id: `eq.${id}`, select: '*', limit: '1' }), {
                    headers: serviceHeaders({}, false)
                }),
                fetch(restUrl('property_images', { property_id: `eq.${id}`, select: 'image_url,display_order', order: 'display_order.asc,id.asc' }), {
                    headers: serviceHeaders({}, false)
                }).catch(() => null)
            ]);
            if (!r.ok) return jsonWithCookies({ success: false, error: 'Unable to fetch property.' }, 502, res);
            const rows = await r.json().catch(() => []);
            const prop = Array.isArray(rows) && rows[0] ? rows[0] : null;
            if (!prop) return jsonWithCookies({ success: false, error: 'Property listing not found.' }, 404, res);
            if (imgRes && imgRes.ok) {
                const imgs = await imgRes.json().catch(() => []);
                if (Array.isArray(imgs) && imgs.length > 0) {
                    prop.gallery_images = imgs.map((i) => i?.image_url).filter(Boolean);
                }
            }
            return jsonWithCookies({ success: true, data: prop }, 200, res);
        }

        const r = await fetch(restUrl('properties', { select: '*', order: 'created_at.desc' }), {
            headers: serviceHeaders({}, false)
        });
        if (!r.ok) return jsonWithCookies({ success: false, error: 'Unable to list properties.' }, 502, res);
        let rows = await r.json().catch(() => []);
        if (!Array.isArray(rows)) rows = [];

        const typeFilter = String(reqUrl.searchParams.get('type') || '').trim().toLowerCase();
        const locFilter = String(reqUrl.searchParams.get('location') || '').trim().toLowerCase();
        const searchFilter = String(reqUrl.searchParams.get('search') || '').trim().toLowerCase();

        if (typeFilter && typeFilter !== 'all') {
            rows = rows.filter((p) => String(p.property_type || '').toLowerCase().includes(typeFilter));
        }
        if (locFilter && locFilter !== 'all') {
            rows = rows.filter((p) => String(p.location || '').toLowerCase().includes(locFilter));
        }
        if (searchFilter) {
            rows = rows.filter((p) =>
                [p.title, p.subdivision_name, p.address, p.city, p.province, p.location, p.property_type, p.description, p.amenities]
                    .some((v) => String(v || '').toLowerCase().includes(searchFilter))
            );
        }

        return jsonWithCookies({ success: true, data: rows }, 200, res);
    }

    if (req.method !== 'POST') {
        return jsonWithCookies({ success: false, error: 'Method not allowed.' }, 405, res);
    }

    if (!isStrictSameOrigin(req) || !verifyCsrfIfAuthenticated(req)) {
        return jsonWithCookies({ success: false, error: 'This request is not allowed.' }, 403, res);
    }

    if (!getServiceRoleKey()) {
        return jsonWithCookies({ success: false, error: 'Server database credentials are not configured.' }, 503, res);
    }

    const adminCheck = await verifyLiveAdminSession(req);
    if (!adminCheck.ok) {
        return jsonWithCookies(
            { success: false, error: adminCheck.error || 'Administrator privileges required.' },
            adminCheck.status === 503 ? 503 : 403,
            res,
            adminCheck.clearCookies?.length ? { cookies: adminCheck.clearCookies } : undefined
        );
    }

    const body = await parseJsonBody(req);
    const action = String(body.action || queryAction || '').trim().toLowerCase();
    const ip = getClientIp(req);

    if (action === 'upload_image') {
        if (!await checkRateLimit({ key: `props_upload:ip:${ip}`, limit: 80, windowSeconds: 300, blockSeconds: 300 })) {
            return jsonWithCookies({ success: false, error: 'Too many image uploads. Please slow down.' }, 429, res);
        }

        const dataUrl = String(body.data_url || body.image || '').trim();
        const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
        if (!match) {
            return jsonWithCookies({ success: false, error: 'Only PNG, JPEG, and WebP images are permitted.' }, 400, res);
        }

        const buf = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
        if (buf.length === 0) {
            return jsonWithCookies({ success: false, error: 'Image file is empty.' }, 400, res);
        }
        if (buf.length > MAX_PROPERTY_IMAGE_BYTES) {
            return jsonWithCookies({ success: false, error: 'Each photo must be 5 MB or smaller.' }, 400, res);
        }

        const detected = detectBufferImageMime(buf);
        if (!detected) {
            return jsonWithCookies({ success: false, error: 'Uploaded file could not be verified as a valid PNG, JPEG, or WebP image.' }, 400, res);
        }

        const serviceKey = getServiceRoleKey();
        const objectPath = `listings/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${detected.ext}`;
        const uploadRes = await fetch(`${SUPABASE_URL}/storage/v1/object/property-images/${objectPath}`, {
            method: 'POST',
            headers: {
                apikey: serviceKey,
                Authorization: `Bearer ${serviceKey}`,
                'Content-Type': detected.mime,
                'x-upsert': 'false',
                'cache-control': '31536000'
            },
            body: buf
        });

        if (!uploadRes.ok) {
            const uploadErr = await uploadRes.text().catch(() => '');
            console.error('[properties/upload_image] Storage upload failed:', uploadRes.status, uploadErr);
            return jsonWithCookies({ success: false, error: 'Failed to store uploaded property image.' }, 502, res);
        }

        return jsonWithCookies({
            success: true,
            url: `${SUPABASE_URL}/storage/v1/object/public/property-images/${objectPath}`,
            bytes: buf.length,
            mime: detected.mime
        }, 200, res);
    }

    if (!await checkRateLimit({ key: `props_admin:ip:${ip}`, limit: 40, windowSeconds: 300, blockSeconds: 300 })) {
        return jsonWithCookies({ success: false, error: 'Too many requests. Please slow down.' }, 429, res);
    }

    if (action === 'sync_accredited') {
        const listRes = await fetch(restUrl('properties', { select: 'id,title,location,image_url', limit: '200' }), {
            headers: serviceHeaders({}, false)
        });
        if (!listRes.ok) {
            return jsonWithCookies({ success: false, error: 'Unable to inspect property catalog.' }, 502, res);
        }
        const existingRows = await listRes.json().catch(() => []);
        const rowsList = Array.isArray(existingRows) ? existingRows : [];
        let createdMidori = null;

        const hasMidori = rowsList.some((p) => {
            const hay = `${p?.title || ''} ${p?.location || ''} ${p?.image_url || ''}`.toLowerCase();
            return hay.includes('midori') || hay.includes('buildings 14');
        });
        if (!hasMidori) {
            const insertRes = await fetch(restUrl('properties'), {
                method: 'POST',
                headers: serviceHeaders({ Prefer: 'return=representation' }, true),
                body: JSON.stringify(CANONICAL_MIDORI_PROPERTY)
            });
            if (!insertRes.ok) {
                return jsonWithCookies({ success: false, error: 'Failed to seed Midori property listing.' }, 502, res);
            }
            const inserted = await insertRes.json().catch(() => []);
            createdMidori = Array.isArray(inserted) ? inserted[0] : inserted;
        }

        return jsonWithCookies({
            success: true,
            created: Boolean(createdMidori),
            data: createdMidori || rowsList.find((p) => {
                const hay = `${p?.title || ''} ${p?.location || ''} ${p?.image_url || ''}`.toLowerCase();
                return hay.includes('midori') || hay.includes('buildings 14');
            }) || null
        }, 200, res);
    }

    if (action === 'create') {
        const { fields, galleryImages, error } = validatePropertyFields(body.payload || body, { requireAll: true });
        if (error) return jsonWithCookies({ success: false, error }, 400, res);

        const ins = await insertPropertySafe(fields);
        if (!ins.ok) {
            return jsonWithCookies({ success: false, error: ins.error }, ins.status || 502, res);
        }
        const createdProp = ins.data;
        const imagesToStore = (Array.isArray(galleryImages) && galleryImages.length > 0)
            ? galleryImages
            : (createdProp?.image_url ? [createdProp.image_url] : []);
        if (createdProp && createdProp.id != null && imagesToStore.length > 0) {
            const limitedImages = imagesToStore.slice(0, MAX_PROPERTY_GALLERY_COUNT);
            const imageRows = limitedImages.map((url, idx) => ({
                property_id: createdProp.id,
                image_url: url,
                display_order: idx + 1,
                is_primary: idx === 0
            }));
            await fetch(restUrl('property_images'), {
                method: 'POST',
                headers: serviceHeaders({ Prefer: 'return=minimal' }, true),
                body: JSON.stringify(imageRows)
            }).catch(() => {});
            createdProp.gallery_images = limitedImages;
        }
        const priceNum = Number(createdProp?.price || 0);
        const priceStr = Number.isFinite(priceNum)
            ? `₱${priceNum.toLocaleString('en-US', { maximumFractionDigits: Number.isInteger(priceNum) ? 0 : 2 })}`
            : '';
        await recordAdminActivity({
            req,
            actorId: adminCheck.session?.id,
            actorEmail: adminCheck.session?.email,
            actorName: adminCheck.user?.full_name || '',
            category: 'properties',
            action: 'property_create',
            actionLabel: 'Created Property',
            targetType: 'property',
            targetId: createdProp?.id ?? '',
            targetLabel: createdProp?.title || fields.title,
            summary: `Listed new ${createdProp?.property_type || fields.property_type || 'Property'} "${createdProp?.title || fields.title}" in ${createdProp?.location || fields.location || ''} (${priceStr}, Status: ${createdProp?.status || fields.status || 'Available'}).`,
            details: {
                property_type: createdProp?.property_type || fields.property_type,
                location: createdProp?.location || fields.location,
                price: priceNum,
                status: createdProp?.status || fields.status,
                gallery_count: imagesToStore.length
            }
        });
        return jsonWithCookies({ success: true, data: createdProp }, 200, res);
    }

    const id = String(body.id ?? body.property_id ?? '').trim();
    if (!/^\d+$/.test(id)) {
        return jsonWithCookies({ success: false, error: 'Valid property ID is required.' }, 400, res);
    }

    if (action === 'update') {
        const { fields, galleryImages, hasGalleryInput, error } = validatePropertyFields(body.payload || body, { requireAll: false });
        if (error) return jsonWithCookies({ success: false, error }, 400, res);
        if (Object.keys(fields).length === 0 && !hasGalleryInput) {
            return jsonWithCookies({ success: false, error: 'No valid property fields supplied.' }, 400, res);
        }

        let propertyBeingArchived = null;
        const isArchiving = String(fields.status || '').trim().toLowerCase() === 'archived';
        const beforeLookup = await fetchPropertyForArchive(id);
        if (isArchiving) {
            if (!beforeLookup.ok) return jsonWithCookies({ success: false, error: 'Unable to load property listing before archiving.' }, 502, res);
            if (!beforeLookup.property) return jsonWithCookies({ success: false, error: 'Property listing not found.' }, 404, res);
            propertyBeingArchived = beforeLookup.property;
        }
        const beforeProp = beforeLookup.ok ? beforeLookup.property : null;

        let updatedProp = null;
        if (Object.keys(fields).length > 0) {
            const r = await fetch(restUrl('properties', { id: `eq.${id}` }), {
                method: 'PATCH',
                headers: serviceHeaders({ Prefer: 'return=representation' }, true),
                body: JSON.stringify(fields)
            });
            if (!r.ok) {
                const errText = await r.text().catch(() => '');
                if (/properties_status_check/i.test(errText) || /23514/.test(errText)) {
                    return jsonWithCookies({
                        success: false,
                        error: 'Archiving requires applying database migration 20261129182000_add_archived_property_status.sql in Supabase.'
                    }, 400, res);
                }
                return jsonWithCookies({ success: false, error: 'Failed to update property listing.' }, 502, res);
            }
            const updated = await r.json().catch(() => []);
            updatedProp = Array.isArray(updated) ? updated[0] : updated;
        } else {
            const r = await fetch(restUrl('properties', { id: `eq.${id}`, select: '*', limit: '1' }), {
                headers: serviceHeaders({}, false)
            });
            if (!r.ok) return jsonWithCookies({ success: false, error: 'Failed to load property listing.' }, 502, res);
            const rows = await r.json().catch(() => []);
            updatedProp = Array.isArray(rows) ? rows[0] : null;
        }

        if (!updatedProp) {
            return jsonWithCookies({ success: false, error: 'Property listing not found.' }, 404, res);
        }

        if (hasGalleryInput) {
            const limitedImages = galleryImages.slice(0, MAX_PROPERTY_GALLERY_COUNT);
            const delRes = await fetch(restUrl('property_images', { property_id: `eq.${id}` }), {
                method: 'DELETE',
                headers: serviceHeaders({ Prefer: 'return=minimal' }, true)
            }).catch(() => null);
            if (delRes && !delRes.ok) {
                console.warn(`[properties/update] Failed clearing old gallery images for #${id}:`, delRes.status);
            }
            if (limitedImages.length > 0) {
                const imageRows = limitedImages.map((url, idx) => ({
                    property_id: Number(id),
                    image_url: url,
                    display_order: idx + 1,
                    is_primary: idx === 0
                }));
                const insImgsRes = await fetch(restUrl('property_images'), {
                    method: 'POST',
                    headers: serviceHeaders({ Prefer: 'return=minimal' }, true),
                    body: JSON.stringify(imageRows)
                }).catch(() => null);
                if (insImgsRes && !insImgsRes.ok) {
                    console.warn(`[properties/update] Failed inserting gallery images for #${id}:`, insImgsRes.status);
                }
            }
            updatedProp.gallery_images = limitedImages;
            updatedProp.image_url = limitedImages[0] || updatedProp.image_url || 'assets/images/property1.jpg';
        }

        let cancelledInquiriesCount = 0;
        if (isArchiving) {
            const cancellation = await cancelPropertyInquiries(propertyBeingArchived);
            if (!cancellation.ok) {
                return jsonWithCookies({ success: false, error: 'Property was archived, but related inquiries could not all be cancelled. Retry archiving this listing to finish.' }, 502, res);
            }
            cancelledInquiriesCount = cancellation.count;
        }

        const changes = beforeProp ? buildPropertyChanges(beforeProp, updatedProp) : [];
        const prevStatus = String(beforeProp?.status || '').trim();
        const nextStatus = String(updatedProp?.status || '').trim();
        const propTitle = updatedProp?.title || beforeProp?.title || `Property #${id}`;
        let actCode = 'property_update';
        let actLabel = 'Updated Property';
        let actSummary = `Updated listing details on "${propTitle}".`;

        if (isArchiving && prevStatus.toLowerCase() !== 'archived') {
            actCode = 'property_archive';
            actLabel = 'Archived Property';
            actSummary = `Archived property "${propTitle}"${cancelledInquiriesCount ? ` (auto-cancelled ${cancelledInquiriesCount} active inquiry/ies)` : ''}.`;
        } else if (prevStatus.toLowerCase() === 'archived' && nextStatus.toLowerCase() !== 'archived') {
            actCode = 'property_restore';
            actLabel = 'Restored Property';
            actSummary = `Restored archived property "${propTitle}" to ${nextStatus || 'Available'}.`;
        } else if (changes.length === 1 && changes[0].field === 'status') {
            actCode = 'property_status_update';
            actLabel = 'Updated Property Status';
            actSummary = `Changed status of "${propTitle}" from ${changes[0].from} to ${changes[0].to}.`;
        } else {
            if (changes.length >= 1 && changes.length <= 2 && !hasGalleryInput) {
                const desc = changes.map((c) => `${c.label} (${c.from} -> ${c.to})`).join(', ');
                actSummary = `Updated ${desc} on "${propTitle}".`;
            } else {
                const changedLabels = changes.slice(0, 4).map((c) => c.label);
                if (hasGalleryInput && !changedLabels.includes('Cover Image')) changedLabels.push('Gallery Photos');
                if (changes.length > 4) changedLabels.push(`+${changes.length - 4} more`);
                if (changedLabels.length > 0) {
                    actSummary = `Updated ${changedLabels.join(', ')} on "${propTitle}".`;
                }
            }
        }

        await recordAdminActivity({
            req,
            actorId: adminCheck.session?.id,
            actorEmail: adminCheck.session?.email,
            actorName: adminCheck.user?.full_name || '',
            category: 'properties',
            action: actCode,
            actionLabel: actLabel,
            targetType: 'property',
            targetId: id,
            targetLabel: propTitle,
            summary: actSummary,
            details: {
                changes,
                gallery_updated: Boolean(hasGalleryInput),
                cancelled_inquiries_count: cancelledInquiriesCount
            }
        });

        return jsonWithCookies({
            success: true,
            data: updatedProp,
            ...(isArchiving ? { cancelled_inquiries_count: cancelledInquiriesCount } : {})
        }, 200, res);
    }

    if (action === 'archive' || action === 'delete' || action === 'restore' || action === 'unarchive') {
        const nextStatus = (action === 'restore' || action === 'unarchive') ? 'Available' : 'Archived';
        let propertyBeingArchived = null;
        const lookup = await fetchPropertyForArchive(id);
        if (nextStatus === 'Archived') {
            if (!lookup.ok) return jsonWithCookies({ success: false, error: 'Unable to load property listing before archiving.' }, 502, res);
            if (!lookup.property) return jsonWithCookies({ success: false, error: 'Property listing not found.' }, 404, res);
            propertyBeingArchived = lookup.property;
        }
        const beforeProp = lookup.ok ? lookup.property : null;
        const r = await fetch(restUrl('properties', { id: `eq.${id}` }), {
            method: 'PATCH',
            headers: serviceHeaders({ Prefer: 'return=representation' }, true),
            body: JSON.stringify({ status: nextStatus })
        });
        if (!r.ok) {
            const errText = await r.text().catch(() => '');
            if (nextStatus === 'Archived' && (/properties_status_check/i.test(errText) || /23514/.test(errText))) {
                return jsonWithCookies({
                    success: false,
                    error: 'Archiving requires applying database migration 20261129182000_add_archived_property_status.sql in Supabase.'
                }, 400, res);
            }
            return jsonWithCookies({
                success: false,
                error: nextStatus === 'Archived' ? 'Failed to archive property listing.' : 'Failed to restore property listing.'
            }, 502, res);
        }
        const updated = await r.json().catch(() => []);
        let cancelledInquiriesCount = 0;
        if (nextStatus === 'Archived') {
            const cancellation = await cancelPropertyInquiries(propertyBeingArchived);
            if (!cancellation.ok) {
                return jsonWithCookies({ success: false, error: 'Property was archived, but related inquiries could not all be cancelled. Retry archiving this listing to finish.' }, 502, res);
            }
            cancelledInquiriesCount = cancellation.count;
        }
        const updatedPropRow = Array.isArray(updated) ? updated[0] : updated;
        const propTitle = updatedPropRow?.title || beforeProp?.title || `Property #${id}`;
        await recordAdminActivity({
            req,
            actorId: adminCheck.session?.id,
            actorEmail: adminCheck.session?.email,
            actorName: adminCheck.user?.full_name || '',
            category: 'properties',
            action: nextStatus === 'Archived' ? 'property_archive' : 'property_restore',
            actionLabel: nextStatus === 'Archived' ? 'Archived Property' : 'Restored Property',
            targetType: 'property',
            targetId: id,
            targetLabel: propTitle,
            summary: nextStatus === 'Archived'
                ? `Archived property "${propTitle}"${cancelledInquiriesCount ? ` (auto-cancelled ${cancelledInquiriesCount} active inquiry/ies)` : ''}.`
                : `Restored archived property "${propTitle}" to Available status.`,
            details: nextStatus === 'Archived'
                ? { cancelled_inquiries_count: cancelledInquiriesCount }
                : { status: 'Available' }
        });
        return jsonWithCookies({
            success: true,
            archived: nextStatus === 'Archived',
            message: nextStatus === 'Archived' ? `Property #${id} archived.` : `Property #${id} restored.`,
            data: updatedPropRow,
            cancelled_inquiries_count: cancelledInquiriesCount
        }, 200, res);
    }

    return jsonWithCookies({ success: false, error: 'Unsupported property action.' }, 400, res);
}

export { handler as fetch };

