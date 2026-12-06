import { MAIN_ADMIN_EMAIL } from './admin-session.js';
import { getClientIp, getServiceRoleKey, normalizeEmail, restUrl, serviceHeaders } from './server-security.js';

const ALLOWED_CATEGORIES = new Set(['properties', 'inquiries', 'accounts', 'profile', 'auth', 'general']);
const REDACTED_KEY_FRAGMENTS = [
    'password',
    'pass_',
    'pwd',
    'hash',
    'secret',
    'token',
    'credential',
    'otp',
    'cookie',
    'private_key'
];

function formatPricePhp(val) {
    const num = Number(val || 0);
    if (!Number.isFinite(num)) return String(val ?? '');
    return `₱${num.toLocaleString('en-US', { maximumFractionDigits: Number.isInteger(num) ? 0 : 2 })}`;
}

function sanitizeDetailValue(key, val, depth = 0) {
    if (depth > 4) return null;
    const keyLower = String(key || '').toLowerCase();
    if (REDACTED_KEY_FRAGMENTS.some((frag) => keyLower.includes(frag))) {
        return '[redacted]';
    }
    if (val === null || val === undefined || typeof val === 'boolean' || typeof val === 'number') {
        return val ?? null;
    }
    if (typeof val === 'string') {
        const stripped = val.trim();
        if (stripped.startsWith('data:image/')) {
            return '[uploaded image]';
        }
        return stripped.length > 400 ? `${stripped.slice(0, 397)}...` : stripped;
    }
    if (Array.isArray(val)) {
        return val.slice(0, 20).map((item) => sanitizeDetailValue('', item, depth + 1));
    }
    if (typeof val === 'object') {
        const cleaned = {};
        for (const [k, v] of Object.entries(val).slice(0, 40)) {
            cleaned[String(k)] = sanitizeDetailValue(k, v, depth + 1);
        }
        return cleaned;
    }
    return String(val).slice(0, 400);
}

export function redactActivityDetails(details) {
    if (!details || typeof details !== 'object') return '{}';
    try {
        return JSON.stringify(sanitizeDetailValue('', details, 0));
    } catch (_) {
        return '{}';
    }
}

export function buildPropertyChanges(before, after) {
    if (!before || !after || typeof before !== 'object' || typeof after !== 'object') {
        return [];
    }
    const trackedFields = [
        ['title', 'Title', 'text'],
        ['status', 'Status', 'text'],
        ['price', 'Price', 'price'],
        ['property_type', 'Type', 'text'],
        ['location', 'Location', 'text'],
        ['subdivision_name', 'Subdivision', 'text'],
        ['city', 'City', 'text'],
        ['province', 'Province', 'text'],
        ['title_status', 'Title Status', 'text'],
        ['bedrooms', 'Bedrooms', 'num'],
        ['bathrooms', 'Bathrooms', 'num'],
        ['lot_area', 'Lot Area (sqm)', 'num'],
        ['floor_area', 'Floor Area (sqm)', 'num'],
        ['carports', 'Carports', 'num'],
        ['storeys', 'Storeys', 'num'],
        ['utilities', 'Utilities', 'text'],
        ['amenities', 'Amenities', 'text'],
        ['description', 'Description', 'longtext'],
        ['image_url', 'Cover Image', 'media']
    ];
    const changes = [];
    for (const [field, label, kind] of trackedFields) {
        const oldVal = before[field];
        const newVal = after[field];
        if (kind === 'price') {
            const oldNum = Number(oldVal || 0);
            const newNum = Number(newVal || 0);
            if (!Number.isFinite(oldNum) || !Number.isFinite(newNum) || Math.abs(oldNum - newNum) < 0.01) continue;
            changes.push({ field, label, from: formatPricePhp(oldNum), to: formatPricePhp(newNum) });
        } else if (kind === 'num') {
            const oldNum = Number(oldVal || 0);
            const newNum = Number(newVal || 0);
            if (!Number.isFinite(oldNum) || !Number.isFinite(newNum) || Math.abs(oldNum - newNum) < 0.001) continue;
            changes.push({ field, label, from: oldNum, to: newNum });
        } else {
            const oldStr = String(oldVal ?? '').trim();
            const newStr = String(newVal ?? '').trim();
            if (oldStr === newStr) continue;
            if (kind === 'media') {
                changes.push({ field, label, from: oldStr ? 'Updated' : 'None', to: 'New photo' });
            } else if (kind === 'longtext') {
                changes.push({ field, label, from: `${oldStr.length} chars`, to: `${newStr.length} chars` });
            } else {
                changes.push({ field, label, from: oldStr || '—', to: newStr || '—' });
            }
        }
    }
    return changes;
}

function getTimedSignal(ms = 2500) {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        return AbortSignal.timeout(ms);
    }
    return undefined;
}

/**
 * Best-effort audit record write to Supabase `admin_activity_logs`.
 * Never throws or fails the primary API response if logging or table migration is unavailable.
 */
export async function recordAdminActivity({
    req = null,
    actorId = null,
    actorEmail = '',
    actorName = '',
    category = 'general',
    action,
    actionLabel = '',
    targetType = '',
    targetId = '',
    targetLabel = '',
    summary = '',
    details = null,
    ipAddress = ''
} = {}) {
    if (!action || !getServiceRoleKey()) return false;
    try {
        const cleanCategory = String(category || 'general').trim().toLowerCase();
        const safeCategory = ALLOWED_CATEGORIES.has(cleanCategory) ? cleanCategory : 'general';
        const cleanEmail = normalizeEmail(actorEmail || MAIN_ADMIN_EMAIL) || MAIN_ADMIN_EMAIL;
        const resolvedName = String(actorName || '').trim()
            || (cleanEmail === MAIN_ADMIN_EMAIL ? 'Miriam Lobren' : cleanEmail);
        const numericActorId = (actorId !== null && actorId !== undefined && /^\d+$/.test(String(actorId).trim()))
            ? Number(String(actorId).trim())
            : null;
        const resolvedIp = String(ipAddress || (req ? getClientIp(req) : '') || '').trim().slice(0, 64);

        const cleanAction = String(action).trim().slice(0, 80);
        if (cleanAction === 'admin_logout') {
            const recentRes = await fetch(restUrl('admin_activity_logs', {
                action: 'eq.admin_logout',
                actor_email: `eq.${cleanEmail}`,
                select: 'created_at',
                order: 'created_at.desc,id.desc',
                limit: '1'
            }), {
                headers: serviceHeaders({}, true),
                ...(getTimedSignal(1500) ? { signal: getTimedSignal(1500) } : {})
            }).catch(() => null);
            if (recentRes && recentRes.ok) {
                const recentRows = await recentRes.json().catch(() => []);
                const latestTs = recentRows?.[0]?.created_at ? Date.parse(recentRows[0].created_at) : NaN;
                if (!Number.isNaN(latestTs) && (Date.now() - latestTs) < 10000) {
                    return true;
                }
            }
        }

        const payload = {
            actor_id: numericActorId,
            actor_email: cleanEmail,
            actor_name: resolvedName.slice(0, 120),
            category: safeCategory,
            action: cleanAction,
            action_label: String(actionLabel || action).trim().slice(0, 120),
            target_type: String(targetType || '').trim().slice(0, 60),
            target_id: targetId === null || targetId === undefined ? '' : String(targetId).trim().slice(0, 120),
            target_label: String(targetLabel || '').trim().slice(0, 200),
            summary: String(summary || '').trim().slice(0, 600),
            details_json: redactActivityDetails(details),
            ip_address: resolvedIp,
            created_at: new Date().toISOString()
        };

        const signal = getTimedSignal(2500);
        const res = await fetch(restUrl('admin_activity_logs'), {
            method: 'POST',
            headers: serviceHeaders({ Prefer: 'return=minimal' }, true),
            body: JSON.stringify(payload),
            ...(signal ? { signal } : {})
        }).catch(() => null);

        return Boolean(res && res.ok);
    } catch (_) {
        return false;
    }
}

function parseIsoDateBound(raw, isEnd = false) {
    if (!raw) return null;
    const text = String(raw).trim();
    if (!text) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
        const ms = Date.parse(`${text}${isEnd ? 'T23:59:59.999Z' : 'T00:00:00.000Z'}`);
        return Number.isNaN(ms) ? null : ms;
    }
    const ms = Date.parse(text);
    return Number.isNaN(ms) ? null : ms;
}

function normalizeLogRow(row) {
    let parsedDetails = {};
    try {
        const raw = row?.details_json;
        if (raw && typeof raw === 'object') {
            parsedDetails = raw;
        } else if (typeof raw === 'string' && raw.trim()) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') parsedDetails = parsed;
        }
    } catch (_) {
        parsedDetails = {};
    }
    return {
        id: row.id,
        actor_id: row.actor_id ?? null,
        actor_email: String(row.actor_email || ''),
        actor_name: String(row.actor_name || 'Miriam Lobren'),
        category: String(row.category || 'general').toLowerCase(),
        action: String(row.action || ''),
        action_label: String(row.action_label || row.action || ''),
        target_type: String(row.target_type || ''),
        target_id: String(row.target_id || ''),
        target_label: String(row.target_label || ''),
        summary: String(row.summary || ''),
        details_json: typeof row.details_json === 'string' ? row.details_json : JSON.stringify(parsedDetails),
        details: parsedDetails,
        ip_address: String(row.ip_address || ''),
        created_at: row.created_at || null
    };
}

export async function fetchAdminActivityLogs({
    category = '',
    search = '',
    dateFrom = '',
    dateTo = '',
    todayStart = '',
    limit = 250,
    offset = 0
} = {}) {
    if (!getServiceRoleKey()) {
        return { ok: false, status: 503, error: 'Server database credentials are not configured.' };
    }

    const res = await fetch(restUrl('admin_activity_logs', {
        select: 'id,actor_id,actor_email,actor_name,category,action,action_label,target_type,target_id,target_label,summary,details_json,ip_address,created_at',
        order: 'created_at.desc,id.desc',
        limit: '1500'
    }), {
        headers: serviceHeaders({}, true)
    }).catch(() => null);

    if (!res) {
        return { ok: false, status: 502, error: 'Unable to reach activity log storage.' };
    }

    if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (res.status === 404 || errText.includes('PGRST205') || errText.includes('admin_activity_logs')) {
            return {
                ok: true,
                migrationPending: true,
                logs: [],
                total: 0,
                all_total: 0,
                stats: {
                    total: 0,
                    filtered: 0,
                    today: 0,
                    week: 0,
                    by_category: { properties: 0, inquiries: 0, accounts: 0, profile: 0, auth: 0, general: 0 }
                }
            };
        }
        return { ok: false, status: 502, error: 'Failed to load admin activity logs.' };
    }

    const rawRows = await res.json().catch(() => []);
    const allRows = (Array.isArray(rawRows) ? rawRows : []).map(normalizeLogRow);

    const nowMs = Date.now();
    const todayStartDefault = new Date(nowMs);
    todayStartDefault.setUTCHours(0, 0, 0, 0);
    const parsedTodayStart = parseIsoDateBound(todayStart, false);
    const todayCutoffMs = parsedTodayStart !== null ? parsedTodayStart : todayStartDefault.getTime();
    const weekCutoffMs = todayCutoffMs - (6 * 24 * 60 * 60 * 1000);

    const byCategory = { properties: 0, inquiries: 0, accounts: 0, profile: 0, auth: 0, general: 0 };
    let todayCount = 0;
    let weekCount = 0;

    for (const entry of allRows) {
        const cat = entry.category || 'general';
        byCategory[cat] = (byCategory[cat] || 0) + 1;
        const ts = entry.created_at ? Date.parse(entry.created_at) : NaN;
        if (!Number.isNaN(ts)) {
            if (ts >= todayCutoffMs) todayCount += 1;
            if (ts >= weekCutoffMs) weekCount += 1;
        }
    }

    const cleanCategory = String(category || '').trim().toLowerCase();
    const cleanSearch = String(search || '').trim().toLowerCase();
    const fromMs = parseIsoDateBound(dateFrom, false);
    const toMs = parseIsoDateBound(dateTo, true);

    const filtered = allRows.filter((entry) => {
        if (cleanCategory && cleanCategory !== 'all' && entry.category !== cleanCategory) {
            return false;
        }
        if (fromMs !== null || toMs !== null) {
            const ts = entry.created_at ? Date.parse(entry.created_at) : NaN;
            if (Number.isNaN(ts)) return false;
            if (fromMs !== null && ts < fromMs) return false;
            if (toMs !== null && ts > toMs) return false;
        }
        if (cleanSearch) {
            const haystack = [
                entry.actor_name,
                entry.actor_email,
                entry.category,
                entry.action,
                entry.action_label,
                entry.target_label,
                entry.target_id,
                entry.summary,
                entry.details_json
            ].join(' ').toLowerCase();
            if (!haystack.includes(cleanSearch)) return false;
        }
        return true;
    });

    const safeLimit = Math.max(1, Math.min(Number(limit) || 250, 1000));
    const safeOffset = Math.max(0, Number(offset) || 0);
    const paged = filtered.slice(safeOffset, safeOffset + safeLimit);

    return {
        ok: true,
        migrationPending: false,
        logs: paged,
        total: filtered.length,
        all_total: allRows.length,
        stats: {
            total: allRows.length,
            filtered: filtered.length,
            today: todayCount,
            week: weekCount,
            by_category: byCategory
        }
    };
}
