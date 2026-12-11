# Database — UrbanScope (Miriam Lobren Real Estate)

This document describes the data layer behind the UrbanScope platform: the
schema, seed data, how migrations work, and how the frontend reaches it.

> Source of truth: [`backend/database.py`](../backend/database.py).
> If this document and the code disagree, the code wins — please update this file.

---

## 1. Overview

| Item | Value |
| :--- | :--- |
| Engine (runtime) | **SQLite 3** via Python's standard `sqlite3` module |
| File | `backend/urbanscope.db` (auto-created, **git-ignored** via `*.db`) |
| Access layer | Raw parameterised SQL in [`backend/routers/`](../backend/routers) — no ORM |
| Connection helper | `get_db_connection()` — `row_factory = sqlite3.Row`, `check_same_thread=False` |
| Schema bootstrap | `init_db()` — runs on import of `backend.app` **and** in the FastAPI lifespan hook |
| Optional cloud mirror | [`supabase/migrations/`](../supabase/migrations) + [`supabase/seed.sql`](../supabase/seed.sql) (Supabase CLI), or the one-shot [`backend/supabase_schema.sql`](../backend/supabase_schema.sql) |

```mermaid
flowchart LR
    Browser["Frontend pages"] -->|"fetch() /api/* + csrf"| GW["frontend/shared/js/supabase.js (REST gateway)"]
    GW -->|"Local SQLite / Dev"| API["backend/app.py + backend/routers/* (FastAPI)"]
    API --> DB[("backend/urbanscope.db (SQLite)")]
    GW -->|"Hosted Vercel /api/*"| VERCEL["api/*.js (Signed cookies + RLS service_role)"]
    VERCEL --> PG[("Supabase Postgres (RLS-locked)")]
    Browser -.->|"Public catalog SELECT only"| PG
```

> [!NOTE]
> `frontend/shared/js/supabase.js` routes all authenticated, inquiry, notification, and
> admin/superadmin requests through backend `/api/*` endpoints (FastAPI locally or Vercel
> serverless handlers in production using `service_role`). Browser `anon` access to Supabase
> is strictly limited by RLS (`20261115031500_security_rls_and_rate_limits.sql`) to public
> `SELECT` queries on `properties` and `property_images`.

---

## 2. Entity Relationship

There are **no foreign keys**. Inquiries reference properties by *title text*,
not by ID, and are not linked to user accounts.

```mermaid
erDiagram
    USERS {
        INTEGER id PK
        TEXT email UK
        TEXT password_hash
        TEXT full_name
        TEXT phone
        TEXT role
        TEXT avatar_url
        TEXT google_id UK
        TIMESTAMP created_at
    }
    PROPERTIES {
        INTEGER id PK
        TEXT title
        TEXT location
        TEXT property_type
        REAL price
        INTEGER bedrooms
        INTEGER bathrooms
        REAL lot_area
        REAL floor_area
        INTEGER carports
        INTEGER storeys
        TEXT status
        TEXT image_url
        TEXT description
        TEXT amenities
        TIMESTAMP created_at
    }
    INQUIRIES {
        INTEGER id PK
        TEXT property_title
        TEXT client_name
        TEXT client_email
        TEXT client_phone
        TEXT message
        TEXT status
        TIMESTAMP created_at
    }
    PROPERTIES ||..o{ INQUIRIES : "matched by title (soft link)"
```

---

## 3. Tables

### 3.1 `users`

Client and admin accounts.

| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, AUTOINCREMENT | Used as JWT `sub` claim |
| `email` | TEXT | UNIQUE, NOT NULL | Stored lower-cased on register; lookups use `LOWER(email)` |
| `password_hash` | TEXT | NOT NULL | Format `"<salt_hex>$<pbkdf2_hex>"` — see §6 |
| `full_name` | TEXT | NOT NULL | |
| `phone` | TEXT | — | Free-form; frontend validates PH formats (`+639…` / `09…`) |
| `role` | TEXT | `CHECK(role IN ('user', 'admin', 'superadmin')) DEFAULT 'user'` | Single-admin RBAC policy: only `miriamalobren@gmail.com` receives `'admin'` via `trg_user_role_insert` / `trg_user_role_update`; all other accounts receive `'user'` (or `'client'` in Postgres). Role promotion/demotion endpoints reject modifications (`400`/`403`). |
| `avatar_url` | TEXT | `DEFAULT 'assets/images/agent.jpg'` | Profile picture image path, Google avatar URL, or data URL (max client upload size: 5MB) |
| `google_id` | TEXT | Partial `UNIQUE` (`idx_users_google_id`) | Google OpenID `sub` identifier linked on Google Sign-In (*added by non-destructive migration*) |
| `google_email` | TEXT | `DEFAULT ''`, partial `UNIQUE` (`idx_users_google_email`) | Lower-cased Gmail address linked via Google Sign-In or Profile & Security linking (*added by non-destructive migration*) |
| `has_password` | INTEGER / BOOLEAN | `DEFAULT 1` (SQLite) / `DEFAULT TRUE` (Postgres) | `false`/`0` when registered directly via Google OAuth without a password; becomes `true`/`1` after adding or resetting a password |
| `license_number` | TEXT | `DEFAULT ''` | Professional real estate broker / agent PRC registration identifier |
| `title` | TEXT | `DEFAULT 'Real Estate Agent'` | Professional title or organizational role |
| `brokerage` | TEXT | `DEFAULT 'UrbanScope'` | Accredited brokerage or realty firm |
| `bio` | TEXT | `DEFAULT ''` | Professional biography and summary |
| `email_verified_at` | TIMESTAMPTZ / TIMESTAMP | SQLite defaults to current time; Supabase is nullable | Set after email-code verification; existing Supabase accounts are backfilled as verified by migration `20261105120000_email_otp_auth.sql`. |
| `created_at` | TIMESTAMP | `CURRENT_TIMESTAMP` | UTC, `YYYY-MM-DD HH:MM:SS` |

### 3.1.1 Authentication challenge storage

SQLite `auth_email_challenges` stores one active challenge per normalized email and purpose (`register` or `password_reset`), with its HMAC digest, expiry, attempt count, and issue time. `auth_email_challenge_requests` stores keyed IP hashes and issue times to enforce the send limit. Neither table stores the plain code or raw requester IP. `trg_users_email_verified_default` marks trusted local account inserts as verified when no timestamp was supplied; pending registrations are held only in the challenge tables and are not inserted as users.

### 3.2 `properties`

Listing catalog shown on the home page, property detail pages, and admin pages.

| Column | Type | Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, AUTOINCREMENT | Used in `property-detail.html?id=…` |
| `title` | TEXT | NOT NULL | Also the join key used by `inquiries.property_title` |
| `location` | TEXT | NOT NULL | e.g. `"Manuyo, Las Piñas City"` (may contain diacritics) |
| `property_type` | TEXT | NOT NULL | Free text — see type values below |
| `price` | REAL | NOT NULL | Philippine Pesos (₱), whole amount |
| `bedrooms` | INTEGER | `3` | |
| `bathrooms` | INTEGER | `2` | |
| `lot_area` | REAL | `120` | m² |
| `floor_area` | REAL | `80` | m² — *added by migration* |
| `carports` | INTEGER | `1` | *added by migration* |
| `storeys` | INTEGER | `2` | *added by migration* |
| `status` | TEXT | `'Available'` | Stored value `'Available'`, `'Reserved'`, `'Sold'` (displayed in the UI as **Finished Project**), `'Under Review'`, or `'Archived'` (`20261129182000_add_archived_property_status.sql`); finished-project and archived listings block inquiry choices/submissions, and `'Archived'` listings are hidden from the homepage. Archiving also changes every related nonterminal inquiry to `Cancelled`, while preserving `Completed`, `Closed`, and already `Cancelled` inquiries. |
| `image_url` | TEXT | — | **Root-relative** path, e.g. `assets/images/property1.jpg` (relative to `frontend/`) |
| `description` | TEXT | — | |
| `amenities` | TEXT | `''` | **Comma-separated** list — *added by migration* |
| `created_at` | TIMESTAMP | `CURRENT_TIMESTAMP` | Catalog sorts `ORDER BY created_at DESC` |

**`property_type` values in use:** `Subdivision`, `Villa`, `Condominium`,
`Townhouse`, `Triplex`. The API also understands `Single Attached`.
The `GET /api/properties?type=` filter maps UI category aliases to these values:

| UI `type` param | Matches `property_type` containing… |
| :--- | :--- |
| `villa`, `villas` | `villa` |
| `townhouse(s)` | `townhouse` |
| `apartment(s)`, `condo`, `condominium(s)` | `condominium` **or** `apartment` |
| `subdivision(s)` | `subdivision` |
| `triplex(es)` | `triplex` |
| `single attached` | `single attached` |
| `luxury`, `luxury villas` | `villa` **or** `price >= 5,000,000` |
| `house-lot`, `house & lot`, `house(s)` | townhouse / subdivision / single attached / triplex / villa |
| anything else | `LIKE %value%` |

### 3.3 `inquiries`

Client consultation / viewing requests submitted from `frontend/pages/inquiry/inquiry.html`.

| Column | Type | Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `property_title` | TEXT | — | API substitutes `"General Inquiry"` when empty |
| `client_name` | TEXT | NOT NULL | Min length 2 (Pydantic) |
| `client_email` | TEXT | NOT NULL | Not linked to `users.email` |
| `client_phone` | TEXT | — | |
| `message` | TEXT | NOT NULL | |
| `status` | TEXT | `'Under Review'` | See lifecycle below |
| `cancelled_by` | TEXT | `NULL` | `'client'` or `'admin'` when `status = 'Cancelled'`, cleared on re-approval (*added by migration*); property archival sets this to `'admin'` for newly cancelled inquiries |
| `created_at` | TIMESTAMP | `CURRENT_TIMESTAMP` | |
| `updated_at` | TIMESTAMP | `CURRENT_TIMESTAMP` | Updated on status or detail modifications (*added by migration*) |

**Status lifecycle (as used by the admin dashboard UI):**

```text
Submitted → Requirements Submitted → Under Review → Approved → Completed
```

`GET /api/stats` counts an inquiry as *pending* when `LOWER(status)` contains
`review` or `pending`.

---


### 3.4 `notifications`

Bi-directional inquiry lifecycle alerts for administrators (client cancellations/deletions) and clients (admin approvals and property-archive cancellations).

| Column | Type | Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `recipient_role` | TEXT | `'admin'` | `'admin'` or `'client'` |
| `recipient_email` | TEXT | `''` | Lower-cased client email when `recipient_role = 'client'` |
| `type` | TEXT | `'info'` | `'cancelled'`, `'approved'`, `'new_inquiry'` |
| `inquiry_id` | INTEGER | — | Soft reference to `inquiries.id` |
| `property_title` | TEXT | `''` | Property or consultation topic |
| `client_name` | TEXT | `''` | Client full name |
| `title` | TEXT | NOT NULL | Notification headline |
| `message` | TEXT | NOT NULL | Notification body |
| `is_read` | INTEGER | `0` | `0` = unread, `1` = read |
| `is_seen` | INTEGER | `0` | `0` = unseen, `1` = seen/toasted (prevents repeat notifications across devices) |
| `created_at` | TIMESTAMP | `CURRENT_TIMESTAMP` | |

### 3.5 `admin_activity_logs`

Persistent audit trail of Realty Administrator actions (`properties`, `inquiries`, `accounts`, `profile`, `auth`).

| Column | Type | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | INTEGER | PK, AUTOINCREMENT | |
| `actor_id` | INTEGER | — | Acting admin user ID |
| `actor_email` | TEXT | `''` | Acting administrator email |
| `actor_name` | TEXT | `'Miriam Lobren'` | Display name snapshot |
| `category` | TEXT | `'general'` | `'properties'`, `'inquiries'`, `'accounts'`, `'profile'`, `'auth'`, `'general'` |
| `action` | TEXT | NOT NULL | Machine action code (`property_create`, `inquiry_approve`, `admin_login`, etc.) |
| `action_label` | TEXT | `''` | Human-readable action badge/label |
| `target_type` | TEXT | `''` | `'property'`, `'inquiry'`, `'user'`, `'profile'`, `'session'` |
| `target_id` | TEXT | `''` | Stringified target resource identifier |
| `target_label` | TEXT | `''` | Display label for target entity |
| `summary` | TEXT | `''` | Single-sentence plain-English summary of what changed |
| `details_json` | TEXT | `'{}'` | Redacted JSON diff/metadata (`changes` array omits passwords/tokens/data-URLs) |
| `ip_address` | TEXT | `''` | Best-effort client IP |
| `created_at` | TIMESTAMP | `CURRENT_TIMESTAMP` | Stored in UTC ISO 8601 |

---

## 4. Search Normalisation

`get_db_connection()` registers a custom SQL function, `NORMALIZE(text)`, backed by
`normalize_text()` in Python. It:

1. Strips diacritics (`Las Piñas` → `las pinas`, `Dasmariñas` → `dasmarinas`)
2. Replaces `-` and `_` with spaces
3. Lower-cases and trims

All property filters compare `NORMALIZE(column) LIKE '%' || NORMALIZE(?) || '%'`,
so a user typing *"las pinas"* matches *"Las Piñas City"*.

> [!IMPORTANT]
> `NORMALIZE()` only exists on connections opened via `get_db_connection()`.
> Opening the DB with a plain `sqlite3.connect()` (or the `sqlite3` CLI) and running
> API queries will fail with `no such function: NORMALIZE`.

---

## 5. Migrations

There is no migration framework. `init_db()` is **idempotent** and non-destructive:

1. `CREATE TABLE IF NOT EXISTS` for the runtime tables.
2. For `properties`, reads `PRAGMA table_info(properties)` and runs
   `ALTER TABLE … ADD COLUMN` for any missing column
   (`floor_area`, `carports`, `storeys`, `amenities`).

**To add a new column:**

1. Add it to the `CREATE TABLE` statement in `init_db()` (for fresh databases).
2. Add a matching `if "<col>" not in existing_cols: ALTER TABLE …` guard (for existing databases).
3. Update the Pydantic models in [`backend/models.py`](../backend/models.py)
   (`*Create`, `*Update`, `*Response`).
4. Update any explicit column lists in `INSERT` statements in [`backend/routers/`](../backend/routers)
   and the seed block in `init_db()`.
5. Mirror the change in Supabase: add a **new** migration with `supabase migration new <name>`
   (never edit an already-applied file in `supabase/migrations/`), update
   [`supabase/seed.sql`](../supabase/seed.sql) if seed rows need the column, and keep
   [`backend/supabase_schema.sql`](../backend/supabase_schema.sql) in sync.
6. Update this document.

Migration `20261105120000_email_otp_auth.sql` adds the cloud email-verification timestamp, server-only challenge tables, and atomic issue/consume RPCs. Apply it before deploying the Vercel password registration and recovery endpoints.

> [!WARNING]
> SQLite cannot drop or rename columns safely with `ALTER TABLE` in older versions,
> and the guard pattern only handles *additions*. Renames/removals require a manual
> table rebuild — or, during development, simply deleting `backend/urbanscope.db`.

---

## 6. Passwords, Google OAuth & Tokens

Defined in [`backend/auth.py`](../backend/auth.py).

- **Hashing:** PBKDF2-HMAC-SHA256, 100,000 iterations, 16-byte random hex salt.
  Stored as `salt$hash` (both hex). Verified with `hmac.compare_digest`. Accounts created
  purely via Google Sign-In receive a PBKDF2 hash of a 256-bit random token.
- **Password Updates (`PUT /api/admin/password` & `PUT /api/auth/password`):** Authenticated users
  and admins can update their password via `PasswordChangeRequest(current_password, new_password)`.
  The backend verifies `current_password` against SQLite `users.password_hash` before hashing and updating.
- **Client & Cloud PBKDF2 Interoperability (`supabase.js` & `api.js`):** Client-side scripts implement
  `verifyPBKDF2()` and `hashPBKDF2()` via native Web Crypto API (`crypto.subtle`), ensuring 100% cryptographic
  interoperability with Python PBKDF2 hashes across Supabase and Vercel hosting.
- **Google OAuth 2.0:** Verifies Google Identity Services `access_token` or `credential` (ID token)
  against `oauth2.googleapis.com/tokeninfo` and `www.googleapis.com/oauth2/v3/userinfo`, enforcing
  audience (`aud`/`azp`) match against `GOOGLE_CLIENT_ID` (from env or `.env`) and `email_verified == true`.
- **Email OTP:** Password registration and forgotten-password recovery use six-digit, single-use email codes. Challenges are stored as HMAC digests, expire after 10 minutes, allow five attempts, and have 60-second resend and 10-per-hour IP-hash limits. FastAPI stores challenge state in SQLite; Vercel uses the service-role-only Supabase issue/consume RPCs added by `20261105120000_email_otp_auth.sql`. Existing cloud users are marked verified by the migration. Password recovery also marks verified after successful email ownership proof. A database trigger prevents anonymous clients from assigning privileged roles, marking accounts verified, changing roles, or changing password hashes. Hosted Superadmin role/account edits and admin password changes use signed-session server functions; local cloud writes require the server-side service-role key.
- **Mail delivery configuration:** Set `RESEND_API_KEY`, a verified `RESEND_FROM_EMAIL` (e.g., `UrbanScope <noreply@miriamlobren.site>`), and private `AUTH_OTP_SECRET` (at least 32 characters). Vercel also needs server-only `SUPABASE_SERVICE_ROLE_KEY`. Apply the migrations before deploying Vercel OTP/API functions; never expose server secrets in frontend code.
- **JWT:** HS256, 7-day expiry, payload `{ sub: "<user id>", email, role, exp, iat }`.
  Secret from env var `URBANSCOPE_SECRET_KEY` (required in production; local development generates a persistent random key under git-ignored `backend/.urbanscope_dev_secret`).
- **Vercel Admin Page Session & API Proxy:** Since Vercel serves the frontend statically, root Routing Middleware (`proxy.js`) verifies a signed `HttpOnly`, `Secure`, `SameSite=Lax` cookie before returning Admin HTML. User login/profile sessions (`api/session.js`) and privileged admin routes (`api/auth/edge-session.js`, `api/inquiries.js`, `api/properties.js`, `api/superadmin/users.js`) use signed `HttpOnly` cookies, CSRF double-submit tokens (`X-CSRF-Token` matching `urbanscope_csrf` cookie), and server-only `SUPABASE_SERVICE_ROLE_KEY`. Configure `VERCEL_ADMIN_SESSION_SECRET` (minimum 32 characters) in Vercel Project Settings before deployment. Admin & Account Management access is restricted exclusively to `miriamalobren@gmail.com`.
- **Client storage:** Non-sensitive display cache and preference keys only (`urbanscope_user`, `urbanscope_admin_profile`, `adminUser`, plus `file:`-only `urbanscope_demo_user`). Plaintext password keys and legacy `urbanscope_jwt_token` fallbacks are never stored on client storage.

---

## 7. Seed Data & Development Bootstrap

Seeding happens inside `init_db()` **only when the table is empty** or missing initial staff hashes, per table.

**Users (No plaintext passwords in source)**

| Email | Role | Password Provisioning | Name |
| :--- | :--- | :--- | :--- |
| `miriamalobren@gmail.com` | `admin` | `SEED_MIRIAM_PASSWORD` env var, or generated once in dev into `backend/.bootstrap_credentials.txt` | Miriam Lobren |

**Properties (7 accredited featured listings)**

| Title | Location | Type | Price (₱) | Specs |
| :--- | :--- | :--- | ---: | :--- |
| Casasuerte | Barangay San Agustin, Trece Martires City, Cavite | Townhouse | 2,500,000 | 2 Beds, 1 Bath, 50.8 sqm |
| Kathleen - Place 5 | Molino 7, Bacoor, Cavite | Townhouse | 6,200,000 | 3 Beds, 2 Baths, 112.0 sqm |
| Liora Homes | Brgy. Malainen Bago, Naic, Cavite | Townhouse | 2,462,400 | 2 Beds, 1 Bath, 44.0 sqm |
| Airmen's Village Triplex | Pulang Lupa Dos, Las Piñas City | Triplex | 8,900,000 | 3 Beds, 3 Baths, 143.78 sqm |
| Benecia Single-Attached | Sihanouk Village, Barangay Talon IV, Las Piñas City | Single Attached | 9,695,000 | 3 Beds, 3 Baths, 117.0 sqm |
| Amore Classico | Benedetto Residences, Barangay Pulang Lupa Uno, Las Piñas City | Townhouse | 7,995,000 | 3 Beds, 3 Baths, 102.0 sqm |
| Midori Mid-Rise Condo – Zone 1 | Zone 1, Buildings 14–21, Dasmariñas, Cavite | Mid-Rise Condominium | 3,140,000 | 2 Beds, 1 Bath, 50.0 sqm |

**Inquiries.** A fresh SQLite database starts with an empty inquiry history. The sample buyer and dashboard counts in the client walkthrough came from a separate local database populated for filming.

> [!CAUTION]
> Seed credentials are for local development only. Change or remove them, and set
> `URBANSCOPE_SECRET_KEY`, before any public deployment.

---

## 8. Common Tasks

**Reset the database** (drops all data, re-seeds on next start):

```powershell
Remove-Item backend\urbanscope.db
python run.py
```

**Verify & re-seed RBAC accounts & triggers**:

```powershell
python backend/seed_rbac.py
```

**Run RBAC migration manually on existing database**:

```powershell
sqlite3 backend/urbanscope.db ".read backend/migration_rbac.sql"
```

**Inspect data** (read-only queries that don't use `NORMALIZE`):

```powershell
python -c "import sqlite3; c=sqlite3.connect('backend/urbanscope.db'); print(c.execute('SELECT id,title,price FROM properties').fetchall())"
```

**Run Database Integrity Checks:**

- From `/pages/superadmin/dashboard.html`, open **System Health** and select **Run Check**.
- Via API: `GET /api/superadmin/integrity` (Requires Superadmin Bearer token)
- Via Swagger UI: `http://127.0.0.1:8000/docs`

The superadmin console also provides account and role governance. When a user account is deleted, all associated inquiry records (`inquiries`), notifications, and appointments for that client are automatically deleted across SQLite and Supabase Cloud, preventing orphaned inquiries on Admin pages. Property listing and inquiry workflows belong to the Agent Admin portal.

---

## 9. Supabase / PostgreSQL Production Schema

[`backend/supabase_schema.sql`](../backend/supabase_schema.sql) is the production-grade PostgreSQL / Supabase
schema. It is 3NF-normalized, enforces foreign key referential integrity, automated triggers, relational views,
performance indexes, and Row Level Security (RLS).

### 9.1 Normalized Relational Structure (12 Tables)

```mermaid
erDiagram
    users ||--o{ properties : "agent_id (manages)"
    users ||--o{ saved_properties : "user_id (bookmarks)"
    users ||--o{ inquiries : "client_id / assigned_agent_id"
    users ||--o{ appointments : "client_id / agent_id"
    users ||--o{ testimonials : "user_id"
    users ||--o{ notifications : "user_id"

    property_types ||--o{ properties : "property_type_id"

    properties ||--o{ property_images : "property_id (1:N photos)"
    properties ||--o{ property_features : "property_id (1:N amenities)"
    properties ||--o{ saved_properties : "property_id"
    properties ||--o{ inquiries : "property_id"
    properties ||--o{ appointments : "property_id"

    inquiries ||--o{ inquiry_documents : "inquiry_id"
    inquiries ||--o{ inquiry_status_history : "inquiry_id"
```

| Table | Purpose | Connected Foreign Keys |
| :--- | :--- | :--- |
| `users` | Accounts, clients, licensed agents, admins | Independent |
| `property_types` | Lookup: Subdivision, Villa, Condominium, Townhouse, Triplex, Single Attached | Independent |
| `properties` | Master catalog of real estate listings | `agent_id` -> `users.id`, `property_type_id` -> `property_types.id` |
| `property_images` | High-res carousel slides & thumbnails | `property_id` -> `properties.id` (CASCADE) |
| `property_features` | Normalized individual amenities | `property_id` -> `properties.id` (CASCADE) |
| `saved_properties` | Client bookmarks & heart favorites | `user_id` -> `users.id`, `property_id` -> `properties.id` (CASCADE) |
| `inquiries` | Client consultations & applications | `client_id` -> `users.id`, `property_id` -> `properties.id`, `assigned_agent_id` -> `users.id` |
| `inquiry_documents` | Verification IDs & proof of income | `inquiry_id` -> `inquiries.id` (CASCADE) |
| `inquiry_status_history` | Audit log of status transitions | `inquiry_id` -> `inquiries.id` (CASCADE), `changed_by` -> `users.id` |
| `appointments` | Scheduled property walkthroughs | `client_id` -> `users.id`, `agent_id` -> `users.id`, `property_id` -> `properties.id` |
| `testimonials` | Verified client reviews & ratings | `user_id` -> `users.id` |
| `notifications` | In-app alerts for users and agents | `user_id` -> `users.id` (CASCADE) |
| `admin_activity_logs` | Persistent audit log of administrator actions | Locked strictly to `service_role` under RLS |

### 9.2 Triggers & Views

- **`update_updated_at_column()`:** Automatically keeps `updated_at` current on row changes.
- **`sync_property_type_name()`:** Synchronizes `properties.property_type` string with `property_types.name` for backward compatibility with frontend queries.
- **`sync_property_primary_image()`:** Sets `properties.image_url` whenever a primary image is designated in `property_images`.
- **`handle_new_inquiry()`:** Auto-generates reference code (e.g. `INQ-2026-0001`) and writes initial audit record into `inquiry_status_history`.
- **Views:** `view_properties_catalog`, `view_inquiries_dashboard`, `view_dashboard_kpis`.

---

## 10. Migration & Supabase Setup Checklist

### 10.1 Supabase CLI migrations (recommended)

```text
supabase/
  config.toml                                Supabase CLI project config
  migrations/20261028000000_initial_schema.sql   Tables, triggers, indexes, views, RLS (no DROPs)
  migrations/20261030230000_admin_profile_fields_and_superadmin_role.sql
                                             users.title / brokerage / bio + 'superadmin' in users_role_check
  migrations/20261102010000_update_default_brokerage.sql
                                             Sets users.brokerage default to 'UrbanScope' and normalizes legacy rows
  migrations/20261102020000_expand_inquiry_status_workflow.sql
                                             Updates inquiries.status CHECK constraint to include all active CRM workflow statuses
  migrations/20261102030000_update_default_user_title.sql
                                             Sets default title to 'Real Estate Agent' and normalizes legacy rows
  migrations/20261102040000_inquiry_lifecycle_notifications.sql
                                             Extends notifications table for admin/client inquiry lifecycle alerts
  migrations/20261102050000_normalize_lead_admin_role_and_email.sql
                                             Normalizes lead agent account to miriam@gmail.com (role: admin), sets superadmin role for urbanscope.cvsu@gmail.com, demotes legacy duplicate id 1 to client, and re-points property agent_id
  migrations/20261103000000_notification_seen_sync.sql
                                             Adds is_seen column to notifications table for persistent cross-device seen and toast suppression sync
  migrations/20261103231500_allow_delete_users_rls.sql
                                             Adds "Allow delete users" RLS policy on users for Superadmin account deletion and purges soft-deleted rows
  migrations/20261105120000_email_otp_auth.sql
                                             Adds email OTP challenges and protection triggers for email verification and password resets
  migrations/20261107035100_set_lead_admin_email_miriamalobren.sql
                                             Sets lead agent account to miriamalobren@gmail.com (role: admin), links properties to agent_id 17, and synchronizes profile credentials
  migrations/20261111120000_set_default_brokerage_cd_miranda_realty.sql
                                             Sets users.brokerage default to 'CD Miranda Realty' and normalizes legacy 'UrbanScope' rows
  migrations/20261111120100_set_default_title_real_estate_salesperson.sql
                                             Sets users.title default to 'Real Estate Salesperson' (RESA RA 9646 compliant) and normalizes legacy 'Real Estate Agent' rows
  migrations/20261115031500_security_rls_and_rate_limits.sql
                                             Locks private tables (users, inquiries, inquiry_documents, appointments, saved_properties, notifications) & property writes strictly to service_role; keeps public SELECT only on properties/property_images; adds security_rate_limits, check_and_increment_rate_limit, and check_auth_email_challenge RPCs
  migrations/20261115143500_otp_service_role_rls_policies.sql
                                             Adds explicit service_role RLS policies on auth_email_challenges and auth_email_challenge_requests and reloads the PostgREST schema cache
  migrations/20261116084500_add_midori_and_update_property_cards.sql
                                             Adds Midori Mid-Rise Condo – Zone 1 and refreshes accredited property card metadata
  migrations/20261116093000_update_gallery_images_kathleen_place_5_and_remove_rfo.sql
                                             Updates Kathleen - Place 5 gallery imagery and removes legacy RFO metadata
  migrations/20261121232500_add_inquiry_cancelled_by.sql
                                             Adds inquiries.cancelled_by ('client' | 'admin') column and CHECK constraint to distinguish client vs. admin cancellations
  migrations/20261126164500_single_admin_miriamalobren.sql
                                             Enforces single-admin policy: grants 'admin' solely to miriamalobren@gmail.com, demotes all other admin/superadmin rows to 'user', re-points property agent_id, and locks Postgres trigger enforcement
  migrations/20261126200000_add_user_has_password.sql
                                             Adds users.has_password boolean column (DEFAULT TRUE), updates protect_user_email_verification() trigger guard, and reloads PostgREST schema cache
  migrations/20261126220000_add_user_google_email.sql
                                             Adds users.google_email column with partial unique index, backfills linked rows, guards google_id/google_email in protect_user_email_verification(), and reloads PostgREST schema cache
  migrations/20261206165000_add_admin_activity_logs.sql
                                             Creates service_role-locked public.admin_activity_logs table and indexes for Realty Administrator audit history and CSV/print reporting
  seed.sql                                   Demo data (users, 6 properties, inquiries, ...)
  scripts/                                   One-off data fixes to paste into the SQL Editor (never auto-run)
```

```bash
supabase start              # local Postgres + Studio (needs Docker)
supabase db reset           # local: re-run all migrations, then seed.sql
supabase link --project-ref <ref>
supabase db push            # remote: apply pending migrations (does NOT run seed.sql)
supabase migration new add_some_column   # create the next migration file
```

> [!NOTE]
> `seed.sql` drops one row from the original script: a second `users` row (id 11) that
> reused `urbanscope.cvsu@gmail.com` with a plaintext password. It broke `UNIQUE(email)`,
> so the whole seed failed.

> [!IMPORTANT]
> **Git-Like Migration History Standard:**
> - **One Migration per Logical Change:** Treat Supabase migrations like Git commit history. Each distinct schema modification, constraint alteration, column addition, or data normalization MUST live in its own separate, atomic migration file. Never bundle unrelated changes into a single file.
> - **Immutable Past History:** Never retroactively edit, reorder, or overwrite an already-applied migration file in `supabase/migrations/`. Always evolve the schema forward with a new timestamped migration.
> - **Strict Idempotency:** Write every statement idempotently (`IF NOT EXISTS`, `DROP … IF EXISTS`, `ALTER … SET DEFAULT`) so fresh local databases, GitHub Actions CI preview branches, and live production can replay the entire sequence cleanly without errors.
> - **Commit Every Migration to Git:** Every migration file must be committed to `main`. If someone runs `supabase db push` with uncommitted migration files, the remote history gets versions the repo lacks, causing Supabase CI checks to fail with *"Remote migration versions not found in local migrations directory"*. Always commit the matching local file alongside the code changes.

### 10.2 One-shot SQL Editor script (legacy)

> [!CAUTION]
> `backend/supabase_schema.sql` begins with `DROP TABLE … CASCADE` and wipes existing data.

1. In Supabase Dashboard, go to **SQL Editor** -> **+ New query**.
2. Paste the entire contents of [`backend/supabase_schema.sql`](../backend/supabase_schema.sql) and press **RUN**.
3. Verify that all 12 tables and views report row counts in the results panel.
4. Obtain the **Project URL** and **API anon key** from **Project Settings -> API**.
5. Supply the credentials to Antigravity to configure the frontend gateway.

### 10.3 Cloud vs Local Database Synchronization Verification

| Environment | Database Engine | Primary Access Gateway |
| :--- | :--- | :--- |
| **Local Development** | SQLite 3 (`backend/urbanscope.db`) | FastAPI REST Endpoints (`/api/*`) |
| **Cloud Production** | Supabase Postgres (Remote Cloud, RLS-locked) | Public read-only catalog (`properties`, `property_images`) via Supabase `anon` key; all PII, auth, inquiries, properties mutations, and Superadmin routes proxied server-side via Vercel `/api/*` using `service_role` |
| **Failover Strategy** | Local Cache & Fallback Tables | Non-sensitive UI/catalog `localStorage` resiliency |

### Viewing preferences

Inquiries store optional `preferred_date` and `preferred_slot` columns. The admin calendar still reads schedule tags from older messages. Apply `20261211000000_inquiry_preferred_schedule.sql` before deploying the hosted API. Local SQLite adds the columns at startup.
