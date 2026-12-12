# UrbanScope — Development Changelog & Chat History

This document records all features, enhancements, bug fixes, user requests, architectural decisions, and verification steps implemented during our pair-programming sessions.

---

## 📌 Session Summary Table

| Date | Category | Summary of Changes | Key Files |
| :--- | :--- | :--- | :--- |
| **Dec 12, 2026** | Homepage FAQs | Matched the FAQ opening and closing motion to the website guide, including immediate toggling with reduced motion. | `frontend/index.css` |
| **Dec 12, 2026** | Website guide | Added a subtle guide entrance and animated section opening and closing, with native keyboard controls and reduced-motion support. | `frontend/shared/css/session.css` |
| **Dec 11, 2026** | Catalog and inquiry workflow | Added device-local listing drafts and previews, a budget filter, linked titles, smaller listing images, consistent prices, inquiry return links and structured viewing requests. Admin decisions now wait for the save result. | Homepage, admin editor, inquiry pages and APIs |
| **Dec 10, 2026** | Client inquiry notifications | Direct admin cancellations and cancellations caused by archiving a listing now show a red X in the notification menu and pop-up. Approval notices use a green check. | `frontend/shared/js/{session,supabase,api}.js`, `frontend/shared/css/session.css` |
| **Dec 6, 2026** | **Admin Activity Log & Report** | Added persistent `admin_activity_logs` audit trail across SQLite and Supabase migration `20261206165000_add_admin_activity_logs.sql` (locked to `service_role`), instrumented local FastAPI and hosted Vercel write/auth handlers (properties, inquiries, accounts, profile/security, admin sign-in/sign-out) while keeping `api/` at 11 functions (`?action=activity-logs` on `api/session.js`), built `/pages/admin/activity.html` with search, category tabs, date range filters, detail inspection modal, CSV export (with formula-injection protection), and print-ready report layout, added a 5-item Recent Activity preview on `/pages/admin/dashboard.html`, and linked Activity Log in the admin sidebar & Help guide | `supabase/migrations/20261206165000_add_admin_activity_logs.sql`, `backend/{database,activity_log,app,supabase_schema}.py/.sql`, `backend/routers/{__init__,activity,auth,inquiries,properties,superadmin}.py`, `lib/admin-activity.js`, `api/{session,properties,inquiries}.js`, `api/superadmin/users.js`, `api/auth/{edge-session,admin-password/change}.js`, `frontend/shared/js/{supabase,api}.js`, `frontend/pages/admin/{activity.*,admin-shell.js,dashboard.*,*.html}`, `docs/{ARCHITECTURE,DATABASE,CHANGELOG}.md` |
| **Dec 3, 2026** | **Property Archive Inquiry Cascade** | Archiving from either admin archive path now cancels related inquiries except `Completed`, `Closed`, and already `Cancelled` rows; records admin attribution, creates client cancellation notifications, clears unread admin notifications, returns cancellation counts, syncs UI events/toasts, and warns admins before archiving | `api/properties.js`, `backend/routers/properties.py`, `frontend/shared/js/{supabase,api}.js`, `frontend/pages/admin/{properties.js,propertylist.html,edit-property.js}`, `README.md`, `docs/{ARCHITECTURE,DATABASE,CHANGELOG}.md` |
| **Nov 29, 2026** | **Expanded Property Listing Fields & Detail Display** | Added `subdivision_name`, `city`, `province`, `address`, `title_status`, and `utilities` inputs across Add Property, Edit Property (plus added missing `bedrooms`, `bathrooms`, `carports`, `storeys`, and `amenities` fields to Edit Property), local SQLite/FastAPI, Vercel `/api/properties`, `supabase.js`/`api.js`, and the public Property Detail `Property Specifications & Legal` grid | `api/properties.js`, `backend/{database,models}.py`, `backend/routers/properties.py`, `frontend/shared/js/{supabase,api}.js`, `frontend/pages/admin/{add-property.html,addproperty.html,add-property.js,edit-property.html,edit-property.js}`, `frontend/pages/properties/property-detail.{js,css}` |
| **Nov 29, 2026** | **Multi-Photo Upload, Reordering & 5 MB Limit** | Added shared `UrbanPropertyGallery` editor (`property-gallery.js`) across Add Property and Edit Property supporting multi-photo upload (up to 20 PNG/JPEG/WebP photos), strict 5 MB per-photo enforcement (frontend + `sanitizeImageUrl` + `sanitize_image_url`), drag-and-drop and arrow/`Set Cover` reordering where Photo #1 sets the homepage `image_url` cover and photos #2+ populate the property detail gallery, plus per-photo Supabase Storage uploads (`api/properties.js` `upload_image` action) and local FastAPI gallery sync | `api/properties.js`, `lib/server-security.js`, `backend/{models,security}.py`, `backend/routers/properties.py`, `frontend/shared/js/{supabase,api}.js`, `frontend/pages/admin/{property-gallery.js,admin-shell.css,add-property.*,addproperty.html,edit-property.*}`, `frontend/index.js`, `frontend/pages/properties/property-detail.js` |
| **Nov 29, 2026** | **Auth OTP Spam/Junk Folder Notice** | Added a prominent `.otp-spam-hint` callout and updated resend/status messages across registration, Google OTP verification, and password reset code screens reminding users to check their Spam or Junk folder | `frontend/pages/auth/{auth.css,register.html,login.html,forgot-password.html,register.js,auth.js,forgot-password.js}` |
| **Nov 29, 2026** | **Mobile Sticky Header & Scroll Lock Fix** | Moved mobile `.nav-locked` / `.sidebar-open` / `.sidebar-is-open` `overflow: hidden` scroll locks from `<body>` to `<html>` (plus `touch-action: none` on active mobile/sidebar backdrops) so opening the mobile hamburger menu or admin sidebar while scrolled down no longer detaches sticky topbars off-screen | `frontend/shared/css/{mobile-shell,common}.css`, `frontend/pages/admin/edit-property.css`, `frontend/shared/js/session.js`, `frontend/pages/admin/admin-shell.js` |
| **Nov 29, 2026** | **Mobile sign-in, account creation, and password reset** | All three forms have rounded top corners over the property photos. Tap or drag the handle to expand or collapse the photo. | `frontend/pages/auth/{login,register,forgot-password}.html`, `auth.js`, `auth.css` |
| **Nov 2026** | **Documentation Reorganization & Lean Agent Instructions** | Created `docs/` (`README.md`, `ARCHITECTURE.md`, `UI_GUIDELINES.md`, `DEPLOYMENT.md`, `DATABASE.md`, `CHANGELOG.md`, `archive/LEGACY_AGENT_NOTES.md`), trimmed root `AGENTS.md` from 338 KB (1,724 lines) down to an untruncated ~9 KB entrypoint encoding explicit output, git, UI, and safety rules, simplified `CLAUDE.md` to import only `@AGENTS.md`, removed root `__pycache__/`, and added `docs/` to `.vercelignore` | `AGENTS.md`, `CLAUDE.md`, `README.md`, `CONTRIBUTING.md`, `.vercelignore`, `docs/**` |
| **Nov 2026** | **Sitewide UI Polish, Single-Admin RBAC & Client Profile/Google Linking** | Standardized Single-Admin architecture (`miriamalobren@gmail.com` sole admin, removed Promote/Demote), added Client Profile & Security (`/pages/account/profile.html`) with `has_password` reminder dot and Gmail linking across client/admin profiles, added sitewide skeleton loaders, mobile scale & scroll-clip fixes, icon-only back buttons, justified property descriptions, navbar scroll-spy & z-index fixes, removed thick left accent borders & admin status/filter dots, and aligned Admin Profile Change Password card size & green icon | `frontend/**`, `api/**`, `lib/**`, `backend/**`, `supabase/migrations/20261126*`, `docs/CHANGELOG.md` |
| **Nov 2026** | **Auth Showcase Overlay Brightness Fix** | Lightened `.showcase-panel .overlay` in `auth.css` from `rgba(12, 28, 17, 0.6)` to `rgba(12, 28, 17, 0.2)` and balanced typography text shadows + indicator dot contrast so the three daylight showcase slides stay bright and legible across Login, Register, and Forgot Password | `frontend/pages/auth/auth.css`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Inquiry Cancellation Attribution (`Cancelled by Client` vs `Cancelled by Admin`)** | Added `inquiries.cancelled_by` column (`'client'` / `'admin'`) across SQLite, FastAPI, Vercel API (with graceful pre-migration fallback), Supabase migration `20261121232500_add_inquiry_cancelled_by.sql`, and frontend gateways (`supabase.js`, `api.js`); updated Admin Dashboard modal, Client Inquiries modal, and Client Inquiry History cards to display **`Cancelled by Admin`** or **`Cancelled by Client`** accurately instead of hardcoding `Cancelled by Client` | `supabase/migrations/20261121232500_add_inquiry_cancelled_by.sql`, `backend/{database,models}.py`, `backend/routers/inquiries.py`, `api/inquiries.js`, `frontend/shared/js/{supabase,api}.js`, `frontend/pages/admin/{clients,dashboard}.js`, `frontend/pages/inquiry/history.js`, `DATABASE.md`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Streamlined Admin Dashboard, Cancelled Stats & Custom Dropdown UI** | Simplified `/pages/admin/dashboard.html` by removing redundant `Property Overview` / `Quick Actions` filler cards, excessive subtitles, `Submitted` / `Requirements Submitted` from the `Inquiry Status` donut chart, and the bottom `Property Listings` table from the dashboard (keeping property management in the left sidebar); added **Cancelled** (red `#ef4444` slice & legend count) to the `Inquiry Status` donut chart and a **Cancelled** KPI card to `/pages/admin/clients.html`; ordered `Property Viewing Calendar` below `Inquiry Status` and `Recent Inquiries` (`4` items) below the calendar with a top-right `View All Inquiries` button and modal Approve/Cancel dropdown; added custom UrbanScope dropdown UI to `/pages/admin/propertylist.html` (`All Statuses`, `Available`, `Sold` + all 9 canonical Property Types) and `/pages/admin/users.html` (`Role Filter`) | `frontend/pages/admin/dashboard.{html,js,css}`, `frontend/pages/admin/clients.{html,js,css}`, `frontend/pages/admin/propertylist.html`, `frontend/pages/admin/properties.js`, `frontend/pages/admin/proplist.css`, `frontend/pages/admin/users.{html,js,css}`, `README.md`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Superadmin Removal & RBAC Accounts/Roles Migration to Admin Portal** | Removed standalone `/pages/superadmin/` console and moved full RBAC **Accounts & Role Access** management (`Create Account`, `Edit`, `Promote`/`Demote`, `Delete`, search & role filtering) into `/pages/admin/users.html`; added `Accounts & Roles` to the Admin sidebar across all Admin pages; updated auth/session/middleware/API guards so all administrators route to `/pages/admin/dashboard.html` and manage accounts at `/pages/admin/users.html` | `frontend/pages/admin/users.{html,js,css}`, `frontend/pages/admin/*.html`, `admin-shell.js`, `api/superadmin/users.js`, `api/session.js`, `proxy.js`, `vercel.json`, `backend/`, `README.md`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Specific Property Inquiry Custom Dropdown UI, Guest Banner Copy & Notification Cleanup** | Wired `#propertySelect` (`Select Listing*`) into `initUrbanSelect()` with property thumbnail previews, price pills, property type/location metadata, and live `_urbanSelectUpdate` sync; aligned `.consultation-fields-grid` columns; simplified `#guestInquiryBanner` copy to `"Already registered? Log in here to auto-fill your contact details and track status."`, removed `<p class="inquiry-note">` from property showcase/detail pages, and removed the `"Recently"` text from notification dropdown cards | `frontend/pages/inquiry/inquiry.html`, `frontend/pages/inquiry/inquiry.js`, `frontend/pages/inquiry/inquiry.css`, `frontend/pages/properties/*.html`, `frontend/shared/js/session.js`, `frontend/pages/admin/admin-shell.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Repo Cleanup, Sitemap & Structure Docs Sync** | Removed unreferenced `PROPERTIES/` raw archive, deleted retired `calculator.css`/`calculator.js` stubs and duplicate `frontend/vercel.json`; refreshed `frontend/sitemap.xml` (`property-detail.html`, `login.html`, `register.html`, `2026-11-18`) and `frontend/robots.txt`; updated `README.md` and `AGENTS.md` folder trees | `README.md`, `AGENTS.md`, `CHANGELOG.md`, `frontend/sitemap.xml`, `frontend/robots.txt` |
| **Nov 2026** | **Sitewide Motion System & Animation Polish** | Added shared easing, duration, and explicit-property transition tokens; tuned hover/menu/modal/toast/theme motion across public, client, Admin, and Superadmin pages; shortened scroll reveals and profile entrances/exits; preserved continuous `infinite` splash ring spin/pulse, terms scroll-hint bounce, and inquiry success pulse animations with CSS variable fallbacks; retained reduced-motion support | `frontend/shared/css/tokens.css`, `common.css`, `session.css`, `splash.css`, `mobile-shell.css`, `frontend/**/*.css`, `frontend/index.js`, `README.md`, `AGENTS.md` |
| **Nov 2026** | **Calculator Feature Removal** | Removed property-page monthly amortization estimators, the homepage affordability matcher, and calculator-based inquiry prefill/banner behavior; retained inert shared asset placeholders under repository file-deletion guidance | `frontend/index.html`, `frontend/index.js`, `frontend/pages/properties/*`, `frontend/pages/inquiry/*`, `frontend/shared/{js,css}/calculator.*`, `frontend/shared/css/mobile-shell.css`, `README.md`, `AGENTS.md` |
| **Oct 2026** | **Admin Features** | Profile picture upload with strict `< 5MB` limit, canvas compression, topbar avatar sync, reset photo option | `profile.html`, `profile.js`, `profile.css` |
| **Oct 2026** | **Admin UI** | Inquiry details modal (`#inquiryModal`) replacing native browser `alert()` popups with mailto trigger | `dashboard.html`, `dashboard.js`, `dashboard.css` |
| **Oct 2026** | **Inquiry Flow** | Consultation intent modal (`#consultationIntentModal`) on homepage for general vs. property inquiries | `index.html`, `index.js`, `index.css` |
| **Oct 2026** | **Inquiry Page** | Dual-mode inquiry form (General Consultation topic picker vs Specific Property picker), pre-selection support | `inquiry.html`, `inquiry.js`, `inquiry.css` |
| **Oct 2026** | **Navigation** | Replaced placeholder hamburger menu in inquiry header with dedicated pill "Go Back" button (`.go-back-btn`) | `inquiry.html`, `inquiry.css` |
| **Oct 2026** | **UI Consistency** | Unified client profile chip (`.profile-chip` / `.profile-menu`) between homepage and inquiry page | `inquiry.html`, `session.js`, `session.css` |
| **Oct 2026** | **Session Menu** | Removed redundant "Browse Properties" link from client profile dropdown menu | `frontend/shared/js/session.js` |
| **Oct 2026** | **Event Handling** | Fixed `session.js` global document click interceptor bypassing consultation modal on homepage | `session.js`, `index.js` |
| **Oct 2026** | **Legal Hub** | Added Terms of Service (`terms.html`) compliant with RESA (RA 9646) and Privacy Policy (`privacy.html`) compliant with DPA (RA 10173) | `frontend/pages/legal/` |
| **Oct 2026** | **Registration Flow** | Same-tab legal link navigation with `?from=register`, mouse/keyboard back button support, and input draft persistence (`sessionStorage`) | `register.html`, `register.js`, `legal.js`, `legal.css` |
| **Oct 2026** | **Google Auth** | Added Google Identity Services (OAuth 2.0) sign-in & sign-up with FastAPI token verification, SQLite `google_id` migration, Supabase cloud sync, and navbar Google avatar rendering | `backend/auth.py`, `backend/app.py`, `backend/database.py`, `supabase.js`, `auth.js`, `session.js` |
| **Oct 2026** | **Inquiry History** | Added client inquiry history page (`history.html`), profile menu link, real-time search, status filtering, stats pills, modify details modal, cancel confirmation modal, and delete permanently | `history.html`, `history.css`, `history.js`, `supabase.js`, `api.js`, `session.js`, `backend/app.py` |
| **Oct 2026** | **Superadmin UI** | Fixed duplicate/unstyled profile dropdown artifact on superadmin console topbar (`session.js` route guard & script removal) | `session.js`, `pages/superadmin/dashboard.html`, `pages/admin/propertylist.html` |
| **Oct 2026** | **Inquiry UX** | Replaced blocking native browser `alert()` on submission with animated success modal (`#inquirySuccessModal`), schedule recap, loading spinner, and toast notice | `inquiry.html`, `inquiry.js`, `inquiry.css` |
| **Oct 2026** | **Database / CI** | Made Supabase migration `20261028000000_initial_schema.sql` idempotent (`IF NOT EXISTS`, drop trigger/policy guards) to fix GitHub Supabase Preview checks | `supabase/migrations/` |
| **Nov 2026** | **Dark Mode Removal** | Completely removed dark mode feature, styles (`theme.css`), and script (`theme.js`) across all 20 HTML pages per user request | `shared/css/theme.css`, `shared/js/theme.js`, HTML files |
| **Nov 2026** | **Repo & Backend Organization** | Removed unused `next-app/` prototype and refactored monolithic `backend/app.py` (1,730 lines) into `backend/middleware.py` and modular `backend/routers/` | `backend/app.py`, `backend/middleware.py`, `backend/routers/*`, `.gitignore`, `.vercelignore` |
| **Nov 2026** | **Rebranding & Standardization** | Removed all legacy CD Miranda references across HTML, JS, backend models, database defaults, and Supabase migrations, standardizing to UrbanScope | Multiple files, `backend/`, `frontend/`, `supabase/migrations/` |
| **Nov 2026** | **Inquiry Success UX** | Refined inquiry success modal (removed bottom-right "Back to Home", added upper-left back arrow, 48-hour response guarantee notice, removed gold gradients) | `frontend/pages/inquiry/inquiry.html`, `inquiry.css`, `inquiry.js` |
| **Nov 2026** | **Client Inquiry History & Approval** | Renamed "My Inquiry History" to "Inquiry History", added admin approval action in dashboard & client modals, added "Approved" green status badge & banner, and real-time cross-tab storage sync | `history.html`, `history.css`, `history.js`, `dashboard.js`, `clients.js` |
| **Nov 2026** | **Professional Title Dynamic Sync** | Dynamic synchronization of lead agent professional title from admin profile to homepage hero, navbar brand, tab title, about section, and footer in real-time across SQLite, Supabase Cloud, and client cache | `profile.html`, `profile.js`, `index.html`, `index.js`, `session.js`, `supabase.js`, `api.js` |
| **Nov 2026** | **Supabase Migrations as Git History** | Adopted git-like atomic migration history standard (`YYYYMMDDHHMMSS_<feature_name>.sql`), added migrations `20261102020000_expand_inquiry_status_workflow.sql` and `20261102030000_update_default_user_title.sql` | `supabase/migrations/`, `DATABASE.md`, `AGENTS.md` |
| **Nov 2026** | **Brand Harmonization** | Harmonized logo dimensions (48x42px), Miriam Lobren agent name typography (18px, 700 weight, 1.2px spacing), and title styling between history and submit inquiry topbars | `frontend/pages/inquiry/history.css`, `frontend/shared/js/session.js` |
| **Nov 2026** | **Cross-Device Password Sync** | Enabled two-way PBKDF2 password sync between SQLite and Supabase Cloud, fixed mobile loopback IP resolution, and set run.py to 0.0.0.0 | `backend/routers/auth.py`, `supabase.js`, `api.js`, `run.py` |
| **Nov 2026** | **Password Visibility Toggle** | Added interactive show/hide password toggle buttons to Current, New, and Confirm password inputs in admin profile settings | `profile.html`, `profile.css`, `profile.js` |
| **Nov 2026** | **Admin Password Invalidation** | Complete invalidation of old passwords upon update, proactive cloud sync on login, and removal of default credential bypasses | `backend/routers/auth.py`, `supabase.js`, `api.js`, `profile.js` |
| **Nov 2026** | **Registration Terms Modal** | Added mandatory scroll-to-accept Terms of Service & Privacy Policy popup modal on registration page before allowing account creation | `register.html`, `register.js`, `auth.css`, `auth.js` |
| **Nov 2026** | **Superadmin RBAC Cloud Sync** | Fixed `Error loading users: Failed to fetch` on Vercel Superadmin Console, added dual-tier Supabase Cloud + FastAPI Superadmin gateway methods, `'client'`/`'user'` role normalization, `users` DELETE RLS migration, and SQLite trigger preservation for admin creation | `pages/superadmin/dashboard.js`, `dashboard.html`, `supabase.js`, `api.js`, `backend/routers/superadmin.py`, `backend/routers/auth.py`, `supabase/migrations/20261103231500_allow_delete_users_rls.sql` |
| **Nov 2026** | **Google Sign-Up Terms Gate** | Enforced mandatory scroll-to-accept Terms of Service & Privacy Policy approval before launching Google OAuth on registration (`#googleSignup`), seamlessly continuing into Google sign-up upon clicking **I Agree** | `frontend/pages/auth/register.js`, `frontend/pages/auth/auth.js` |
| **Nov 2026** | **Navbar Alignment** | Aligned client inquiry and history page navigation with the homepage standard navbar, logos, and session profile chip | `inquiry.html`, `inquiry.css`, `history.html`, `history.css` |
| **Nov 2026** | **Deployment Environments** | Configured GitHub production and preview environments integrated with Vercel Bot automated builds | `README.md`, `AGENTS.md`, GitHub Settings |
| **Nov 2026** | **Resend Email Auth & Custom Domain** | Removed Google SMTP (`SMTP_USER`/`SMTP_PASS`/`nodemailer`/`smtplib`) and switched OTP registration and password recovery exclusively to Resend (`noreply@miriamlobren.site`) | `lib/email-auth.js`, `backend/auth_otp.py`, `backend/routers/auth.py`, `api/auth/**` |
| **Nov 2026** | **Full-Stack Security Hardening** | Locked down Supabase RLS (`service_role` private/write + public property `SELECT`), moved private/admin mutations to 11 Vercel `/api/*` proxies (`<= 12` limit) with signed `HttpOnly`/CSRF cookies, added DB rate limits (`check_and_increment_rate_limit`), fail-closed prod secrets, honeypot/timing/Turnstile bot defense, PBKDF2 hashing, XSS/SQLi/upload magic-byte guards, CSP/HSTS/HTTPS headers, and credential/debug scrubbing | `proxy.js`, `api/**`, `lib/*`, `supabase/migrations/20261115031500_security_rls_and_rate_limits.sql`, `backend/**`, `frontend/**`, `vercel.json` |
| **Nov 2026** | **Vercel Proxy Schema & Routing Fix** | Restored `vercel.json` `"proxy"` to valid object schema (`{ "entrypoint": "proxy.js", "matcher": [...] }`), replaced `/` -> `/frontend/index.html` redirects with clean rewrites (`/`, `/favicon.ico` -> `favicon.jpg`, `/robots.txt`, `/sitemap.xml`, `/pages/:path*`, `/shared/:path*`, `/assets/:path*`), and split admin cache/noindex header rules into clean `:path*` patterns | `vercel.json`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Supabase Service Key & Session Secret Resolution** | Added quote-safe resolution across `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_KEY`, `STORAGE_SUPABASE_*`, and `<PREFIX>_SUPABASE_*` integration aliases (blocking accidental publishable keys) in both Node and FastAPI backends, plus clean HTTP `503` session-secret guard in `api/session.js` | `lib/server-security.js`, `lib/admin-session.js`, `api/session.js`, `backend/security.py`, `backend/routers/auth.py`, `backend/routers/superadmin.py`, `.env.example` |
| **Nov 2026** | **Session Hydration & Schema Resilience** | Fixed post-login homepage navbar reverting to guest mode (`PGRST204` / case-sensitive `email` lookup on `GET /api/session?action=me` wiping cookies) via `select: '*'` + `fetchUserByEmailResult`, transient `503` cookie preservation, `writeUserMutation` schema fallback, `edge-session`/`users` `select: '*'`, and Web `Request` stream handling in `parseJsonBody` | `api/session.js`, `api/auth/edge-session.js`, `api/superadmin/users.js`, `lib/email-auth.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Instant Navbar Hydration & Inquiry History Unwrapping** | Eliminated login/profile navbar flicker via optimistic `session.css` / `session.js` rendering and non-destructive guest restoration; fixed empty Inquiry History & proxied lists on Vercel by unwrapping `body.data` via `extractApiArrayPayload` / `extractApiObjectPayload` in `supabase.js` & `api.js` and adding normalized email fallback in `api/inquiries.js` | `frontend/shared/css/session.css`, `frontend/shared/js/session.js`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js`, `api/inquiries.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Page Load Caching & Real-Time Inquiry/Notification Sync** | Removed unused blocking `@supabase/supabase-js@2` CDN scripts across 21 HTML pages, added `READ_CACHE` in-flight dedupe/caching (`properties`, `currentUser`, `adminNotifications`, `clientNotifications`) and parallel client notification fetching in `supabase.js`/`api.js`, parallelized serverless `api/inquiries.js` notification/rate-limit queries, eliminated redundant `getUser()` and hosted KPI calls, and tightened visible-tab polling & focus sync from 180s/30s down to 20–25s/5–8s across `session.js`, `admin-shell.js`, `dashboard.js`, `clients.js`, and `history.js` | `api/inquiries.js`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js`, `frontend/shared/js/session.js`, `frontend/pages/admin/*.js`, `frontend/pages/inquiry/history.js`, HTML files |
| **Nov 2026** | **Google Auth Crash Resilience & Duplicate-OTP Fix** | Hardened `api/session.js` against unhandled plain-text HTTP 500 crashes (`handleSessionRequest` top-level `try/catch`, `AbortSignal.timeout` + `try/catch` on Google `tokeninfo`/`userinfo` & `or=(google_id...,email...)` lookup fallback, `issueOtp`/`consumeOtp` error & rate-limit handling), unified quote-safe `getGoogleClientId()` and `cleanEnvSecret(RESEND_API_KEY)` in `lib/server-security.js`/`lib/email-auth.js`/`api/auth/edge-session.js`, prevented double OTP emails on first-time Google sign-in in `auth.js`, and surfaced HTTP status/timeout diagnostics in `supabase.js`/`api.js` | `api/session.js`, `api/auth/edge-session.js`, `lib/server-security.js`, `lib/email-auth.js`, `frontend/pages/auth/auth.js`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js` |
| **Nov 2026** | **OTP Challenge Table Fallback & Schema Diagnostics** | Added `auth_email_challenges` REST fallback in `lib/email-auth.js` (`issueOtpViaTable` / `verifyChallengeViaTable`) when OTP RPCs return `404`/`PGRST202`, structured error mapping (`mapOtpErrorMessage` distinguishing unapplied migrations vs rejected service credentials vs transient errors) across `api/session.js` & `/api/auth/*`, and added idempotent migration `20261115143500_otp_service_role_rls_policies.sql` | `lib/email-auth.js`, `api/session.js`, `api/auth/register/*.js`, `api/auth/password/reset/*.js`, `supabase/migrations/20261115143500_otp_service_role_rls_policies.sql`, `DATABASE.md`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Signed HttpOnly OTP Cookie Fallback & Cloud Schema Compatibility** | Added Tier 3 HMAC-signed `HttpOnly` challenge cookie fallback (`urbanscope_otp_challenge` with `timingSafeEqual`, 60s cooldown, 10m TTL, 5-attempt lockout, nonce replay guard, and `getOtpBindFingerprint` password-hash binding) in `lib/email-auth.js` when both Supabase RPCs and `auth_email_challenges` table return `OTP_SCHEMA_MISSING`; wired cookie merging across `api/session.js`, `api/auth/register/{start,check,verify}.js`, and `api/auth/password/reset/{request,confirm}.js`; upgraded `getCloudUser` / `getCloudUserById` / `writeCloudUserMutation` for pre-migration `users` schemas | `lib/email-auth.js`, `api/session.js`, `api/auth/register/*.js`, `api/auth/password/reset/*.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Fast Client Approval Notifications** | Accelerated client approval notifications across the full stack: added non-blocking/timeout-bounded Resend approval email dispatch (`backend/auth_otp.py`, `backend/routers/inquiries.py`, `api/inquiries.js`), schema-resilient `insertNotificationSafe` (`PGRST204` optional column stripping), inline `inquiries` payload in `GET ?action=notifications`, `mode='seen'` + scoped `inquiry_ids` in `mark-notifications`, lowered `READ_CACHE` TTLs (`1500 ms`/`2000 ms`) with `prefetchedInquiries` + `BroadcastChannel('urbanscope_notifications')` in `supabase.js`/`api.js`, fixed `'urbanscope_client_notifications'` storage listener + pre-warmed `init()` + `5000 ms` polling in `session.js`, and scoped read-marking + adaptive `4000 ms`/`10000 ms` polling in `history.js` | `api/inquiries.js`, `backend/auth_otp.py`, `backend/routers/inquiries.py`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js`, `frontend/shared/js/session.js`, `frontend/pages/inquiry/history.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Single-Checkmark Toast Deduplication** | Removed duplicate literal `✓` prefixes from toast callers in `history.js` (`#toastNotice` already renders an SVG checkmark) and `admin/*.js` (`showFeedbackToast` already prepends `<span class="toast-icon-success">✓</span>`), added defensive leading-icon stripping in `showToast` and `showFeedbackToast` (`supabase.js`, `api.js`, `session.js`), and added timer cleanup in `history.js` `showToast` | `frontend/pages/inquiry/history.js`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js`, `frontend/shared/js/session.js`, `frontend/pages/admin/*.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Theme-Matched Scrollbars, `color-scheme` & Remember-Me Checkbox** | Fixed gray native scrollbars (`.client-notif-list`, page viewports, modals, dropdowns) and dark-gray Remember Me / Terms checkboxes caused by `<meta name="color-scheme" content="light dark">` under OS dark mode: switched HTML defaults to `content="light"`, added explicit light/dark `color-scheme` + CSS variable branded rounded scrollbars (`mobile-shell.css`, `common.css`, `session.css`, `admin-shell.css`, `dashboard.css`, syncing dynamically in `supabase.js`/`api.js`), and styled `.remember-label input[type="checkbox"]` with `appearance: none` in `auth.css` | `frontend/shared/css/mobile-shell.css`, `frontend/shared/css/common.css`, `frontend/shared/css/session.css`, `frontend/pages/auth/auth.css`, `frontend/pages/admin/admin-shell.css`, `frontend/pages/superadmin/dashboard.css`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js`, 25 HTML files, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Transactional Email Deliverability & Anti-Spam Hardening** | Upgraded Resend OTP, password reset, and inquiry approval emails in both Node and FastAPI: added unique per-email `X-Entity-Ref-ID` headers (`randomUUID()` / `uuid.uuid4()`), optional verified-domain `RESEND_REPLY_TO` support (`getValidReplyTo` / `get_valid_reply_to`), full HTML5 table-based transactional document wrapper (`wrapEmailHtmlDocument` / `wrap_email_html_document`) with balanced plain-text parity and `miriamlobren.site` identity footer, unique per-code OTP subjects, and documented Namecheap DMARC/mailbox alignment steps | `lib/email-auth.js`, `backend/auth_otp.py`, `api/inquiries.js`, `backend/routers/inquiries.py`, `.env.example`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Forgot Password Unregistered Email Error Handling** | Blocked OTP generation and delivery on unregistered/deleted/Google-only emails in `api/auth/password/reset/request.js` and `backend/routers/auth.py` (`404 EMAIL_NOT_REGISTERED`, `400 GOOGLE_ACCOUNT_NO_PASSWORD`), preserved error codes in `supabase.js`/`api.js`, updated `forgot-password.js`/`forgot-password.css` to stay on Step 1 with clear error banners and `Create an account` / `Go to Log In` links, and removed inline color overrides breaking dark-mode error styling | `api/auth/password/reset/request.js`, `backend/routers/auth.py`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js`, `frontend/pages/auth/forgot-password.js`, `frontend/pages/auth/forgot-password.css`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Legal Pages Vector Contact Icons** | Replaced emoji glyphs (`📍`, `📧`, `📞`) in the Section 10 contact callout cards on `terms.html` and `privacy.html` with accessible inline SVG icons (`.legal-contact-icon`, `.legal-contact-row`) and theme-aware `.legal-contact-link` styling in `legal.css` | `frontend/pages/legal/terms.html`, `frontend/pages/legal/privacy.html`, `frontend/pages/legal/legal.css`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Admin Dashboard Total Clients KPI Fix** | Fixed `Total Clients` showing `0` on hosted Vercel Admin Dashboard without weakening Superadmin PII isolation: added staff-gated aggregate `GET /api/inquiries?action=stats` in `api/inquiries.js`, wired `apiGetDashboardKPIs()` in `supabase.js`/`api.js`, enabled cross-host KPI fetching with `cachedDashboardKpis` caching in `frontend/pages/admin/dashboard.js`, and excluded soft-deleted users in `backend/routers/system.py` | `api/inquiries.js`, `frontend/shared/js/supabase.js`, `frontend/shared/js/api.js`, `frontend/pages/admin/dashboard.js`, `backend/routers/system.py`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Admin Property Actions Dropdown** | Consolidated the 4 horizontal property table buttons (`View`, `Edit`, `Mark Sold`, `Delete`) on Admin Dashboard and Manage Properties into a single compact `Actions` dropdown powered by a shared portal menu (`UrbanPropertyActionMenu`) with full keyboard nav, viewport flip, and dark-mode styling | `frontend/pages/admin/admin-shell.js`, `frontend/pages/admin/admin-shell.css`, `frontend/pages/admin/dashboard.js`, `frontend/pages/admin/dashboard.css`, `frontend/pages/admin/properties.js`, `frontend/pages/admin/proplist.css`, `frontend/shared/css/mobile-shell.css`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Card Photo Refresh, TCP UI Removal & Midori Mid-Rise Condo Onboarding** | Updated main card photos from `./PROPERTIES/` (`amore-facade.jpg`, `benecia-facade.jpg`, `kathleen-facade.jpg`), removed all user-facing TCP UI and computation/TCP flyer sheets across homepage, showcase/detail pages, and calculator labels, onboarded 7th accredited listing **Midori Mid-Rise Condo – Zone 1** (`midori.html`, 13 photos, homepage/filters/affordability matcher/inquiry/admin sync, `backend/database.py` SQLite sync, `supabase/seed.sql`, `backend/supabase_schema.sql`, `supabase/migrations/20261116084500_add_midori_and_update_property_cards.sql`), and expanded admin accredited counts from 4 to 7 | `frontend/index.html`, `frontend/index.js`, `frontend/pages/properties/*`, `frontend/shared/js/{calculator,supabase,api}.js`, `frontend/pages/inquiry/inquiry.js`, `frontend/pages/admin/{properties,dashboard}.js`, `backend/database.py`, `supabase/`, `AGENTS.md`, `DATABASE.md`, `README.md`, `CHANGELOG.md` |
| **Nov 2026** | **Sequenced `PROPERTIES/` Gallery Sync, Airmen 1-Photo & `Kathleen - Place 5` Rename** | Removed 50 obsolete gallery images and synced exact `./PROPERTIES/` sequences (Casasuerte 8, **Kathleen - Place 5** 10, Liora Homes 12, Airmen 1 photo only, Benecia 14, Amore Classico 13), hid single-image carousel/lightbox arrows in `property-detail.js`, removed Benecia & Amore RFO badges/text across UI and DB, and renamed `Kathleen` to **`Kathleen - Place 5`** with idempotent SQLite sync & migration `20261116093000` | `frontend/assets/images/`, `frontend/index.{html,js}`, `frontend/pages/properties/*`, `frontend/shared/js/{calculator,supabase,api}.js`, `frontend/pages/inquiry/inquiry.js`, `frontend/pages/admin/{properties.js,propertylist.html}`, `backend/`, `supabase/`, `AGENTS.md`, `DATABASE.md`, `CHANGELOG.md` |
| **Nov 2026** | **Homepage Footer Agent Tagline Alignment** | Updated homepage `#footerAgentBio` in `frontend/index.html` and `renderHomepageAgentDetails()` in `frontend/index.js` so the homepage bottom bio displays the concise licensed brokerage tagline matching showcase footers rather than duplicating the About Me bio | `frontend/index.html`, `frontend/index.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Admin 7-Property Sync & Midori Auto-Seeding** | Fixed Admin Property List & Dashboard showing only 6 listings when remote Supabase lacked Midori: added staff-guarded `sync_accredited` action in `api/properties.js`, extracted `getStaticFallbackProperties()` + numeric-zero preservation + local SQLite accredited merge + `apiEnsureAccreditedProperties()` + delete suppression in `supabase.js`/`api.js`, and wired shared `filterAndSyncAccreditedProperties()` in `admin-shell.js` across `properties.js` & `dashboard.js` | `api/properties.js`, `frontend/shared/js/{supabase,api}.js`, `frontend/pages/admin/{admin-shell,properties,dashboard}.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Remove `View Listing` from Property Actions Dropdown** | Removed the `View Listing` menu item from `UrbanPropertyActionMenu` in `frontend/pages/admin/admin-shell.js` so the compact `Actions` dropdown displays `Edit Property`, `Mark Sold`/`Mark Available`, and `Delete` | `frontend/pages/admin/admin-shell.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Table Center-Cursor Vertical Page Scroll Fix** | Fixed vertical mouse-wheel scrolling getting trapped when cursor rests over centered `.table-container`/`.table-wrapper` tables (Manage Properties, Dashboard, Clients, Superadmin) by scoping `overscroll-behavior-x: contain`, `overscroll-behavior-y: auto`, and `overflow-y: hidden` on horizontal table wrappers instead of all-axis `overscroll-behavior: contain` | `frontend/shared/css/mobile-shell.css`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Manage Properties `+ Add Property` & Creation Flow Fix** | Wired `#openAddModalBtn` on `propertylist.html` to `add-property.html?from=propertylist` (removing the dead modal stub), added required positive price validation, PNG-to-JPEG upload compression & fail-closed save handling in `add-property.{html,js}`, derived `city`/`province`, allowed `'Under Review'` & added `PGRST204` retry (`insertPropertySafe`) in `api/properties.js`, and preserved newly created properties across gateways, admin pages & homepage `#propertyGrid` | `propertylist.html`, `proplist.css`, `properties.js`, `add-property.{html,js}`, `api/properties.js`, `admin-shell.js`, `dashboard.js`, `supabase.js`, `api.js`, `index.js` |
| **Nov 2026** | **Zero-Flicker Detail Page & Custom Uploaded Property Gallery** | Eliminated the Casasuerte flash and stray showcase thumbnails on `property-detail.html?id=...` by removing static Casasuerte HTML placeholders, adding synchronous `localStorage` pre-hydration + `.detail-hydrating` fade, rebuilding `.thumbnails-row` strictly from the listing's own uploaded image(s), and persisting single or multiple uploaded photos across `add-property.js`, `api/properties.js`, `supabase.js`/`api.js`, and `backend/` (`property_images`) | `property-detail.{html,css,js}`, `add-property.js`, `api/properties.js`, `supabase.js`, `api.js`, `backend/{database,models,routers/properties}.py` |
| **Nov 2026** | **Homepage Affordability Matcher Dynamic Sync** | Wired `UrbanCalculator.updateBudgetMatcherProjects()` (`calculator.js`) to `loadHomeProperties()` (`index.js`) with `normalizeMatcherProjects()`, `computeRequiredSalaryForPrice()`, `resolveMatcherImageSrc()` (`data:image/` & `https://` preservation without path prefixing), and `escMatcherHtml()` escaping so newly added admin properties appear dynamically in `#bmProjectsList` and increment `#bmMatchCount` | `frontend/shared/js/calculator.js`, `frontend/index.js`, `AGENTS.md`, `CHANGELOG.md` |
| **Nov 2026** | **Instant Admin-to-Home Refresh Sync** | Eliminated post-refresh listing pop-in delay on homepage `#propertyGrid` and Affordability Matcher by synchronously hydrating cached live + admin properties at frame 0 (`getInitialCachedHomeProperties`), deduplicating unchanged live updates (`getHomePropertyListSignature`), parallelizing local+remote `apiGetProperties` requests (`apiGetLocalPropertiesFast`), hardening cache saves against `QuotaExceededError` (`persistPropertyListToCache`), and broadcasting cross-tab/back-button updates (`BroadcastChannel` + `storage`) | `frontend/index.js`, `frontend/shared/js/{supabase,api}.js`, `AGENTS.md`, `CHANGELOG.md` |

---

## 🔍 Detailed Chronological Log of User Requests & Implementations

### 1. Admin Profile Picture Upload (< 5MB Limit)
- **User Prompt:** *"is it possible to add here a change profile picture and must less than 5mb"*
- **Rationale & Implementation:**
  - Administrators needed the ability to upload and update their profile picture from the `/pages/admin/profile.html` settings page.
  - Added a file input strictly enforcing a **5MB limit** (`file.size <= 5 * 1024 * 1024`), rejecting larger files with an inline warning.
  - Validates image MIME types (`image/png`, `image/jpeg`, `image/webp`).
  - Utilizes HTML5 canvas downsampling to resize and compress avatars into an optimized Data URL.
  - Automatically synchronizes all topbar avatar circles and dropdown menus via `syncAdminProfileDisplay()`.
  - Added a **"Reset Photo"** button allowing administrators to revert back to Miriam Lobren's default photo anytime.
  - Non-destructive SQLite schema support for `avatar_url` in the database.

---

### 2. Consultation Intent Flow & Dual-Mode Inquiry System
- **User Prompt:** *"when im logged in, and when i click this, it redirect to the property i dont want, it should be redirect first to task if it inquiry for property or just asking for specific something"*
- **Rationale & Implementation:**
  - Previously, clicking "Book a Free Consultation" on the homepage directly redirected clients to the inquiry form with a random pre-selected property.
  - Implemented an interactive consultation intent modal (`#consultationIntentModal`) presenting two clear choices:
    1. **General Consultation / Question** (`pages/inquiry/inquiry.html?type=general`): For site viewing, loan pre-approval, and general real estate questions without selecting a specific property.
    2. **Inquire About a Specific Property** (`pages/inquiry/inquiry.html?type=property`): For inquiring on verified accredited listings.
  - In `frontend/pages/inquiry/inquiry.html`:
    - Added segmented mode tabs (`[ General Consultation / Question ]` / `[ Specific Property Inquiry ]`) allowing clients to switch between modes anytime.
    - In **General Consultation mode**: The property summary card is replaced by a Consultation Topic selector and optional date/time schedule picker.
    - In **Property Inquiry mode**: Properties load dynamically via `apiGetProperties()` into `<select id="propertySelect">`, updating thumbnail, title, location, specs, and price in real-time.
    - Property detail and showcase pages (`property-detail.html`, `Liora.html`, `Airmen.html`) pass `?type=property&id=...` or `?title=...` to ensure property-specific inquiries pre-select the correct listing.

---

### 3. Consultation Intent Trigger Event Interception Fix
- **User Prompt:** *"when i click this, it should directly go, it should ask first which one to inquire"*
- **Bug Diagnosis:**
  - `frontend/shared/js/session.js` had a global `document.addEventListener('click', ...)` handler that caught any link containing `inquiry.html` and immediately executed `location.href = href;`, completely intercepting and bypassing the consultation modal.
- **Resolution:**
  - In `session.js`, added checks: `if (e.defaultPrevented) return;` and guarded against elements with `data-bypass-session-nav="true"`, `.cta-consult-btn`, or `#ctaConsultBtn`.
  - In `index.js`, attached the consultation modal click listener using capture phase (`true`) with `e.preventDefault()` and `e.stopPropagation()`.

---

### 4. Inquiry Topbar Navigation & "Go Back" Button
- **User Prompt:** *"remove this on the submit inquiry page, change to go back."*
- **Rationale & Implementation:**
  - The inquiry page had a non-functional placeholder hamburger menu icon in its topbar.
  - Replaced it with a dedicated pill **"Go Back"** button (`.go-back-btn`) containing an SVG left arrow and label.
  - Triggers `window.history.back()` with a fallback to `../../index.html` if direct entry occurred.

---

### 5. Unified Profile Chip Across Home and Inquiry Pages
- **User Prompt:** *"the ui of this should be same on the home page"*
- **Rationale & Implementation:**
  - The inquiry page previously had an outdated, static two-line client badge and placeholder notification bell.
  - Replaced it with the exact unified profile chip (`.profile-chip` / `.profile-menu`) used on the homepage.
  - Renders the dark green circular avatar with client initials, user first name, dropdown chevron toggle, and dropdown menu (Home, Submit an Inquiry, Sign Out).

---

### 6. Session Dropdown Menu Clean-Up
- **User Prompt:** *"remove the browse property here"*
- **Rationale & Implementation:**
  - The public properties catalog (`properties.html`) was deprecated earlier in favor of featured showcase listings.
  - Removed the redundant "Browse Properties" item from the user profile dropdown in `frontend/shared/js/session.js`.

---

### 7. Terms of Service & Privacy Policy Legal Pages
- **User Prompt:** *"add terms of services and privacy policy"*
- **Rationale & Implementation:**
  - Built a dedicated legal hub under `frontend/pages/legal/` (`terms.html`, `privacy.html`, and `legal.css`).
  - **Terms of Service (`terms.html`)**:
    - Tailored to Philippine real estate brokerage operations for Miriam Lobren / UrbanScope.
    - Fully compliant with **Republic Act No. 9646** (Real Estate Service Act - RESA), Professional Regulation Commission (PRC), and DHSUD.
    - 10 sections: Acceptance & Scope, Real Estate Representation, Property Listings & Pricing, Site Viewing & Consultations, Client Accounts & Security, Reservations & Financing, Intellectual Property, Limitation of Liability, Governing Philippine Law (Las Piñas City & Cavite jurisdiction), and Contact Details.
  - **Privacy Policy (`privacy.html`)**:
    - Fully compliant with the **Philippine Data Privacy Act of 2012** (Republic Act No. 10173) and National Privacy Commission (NPC) circulars.
    - 10 sections: Commitment to Privacy, Information We Collect, How We Collect Data, Purpose of Processing, Disclosure & Sharing, Data Storage & Security, Retention Period, Statutory Data Subject Rights, Cookies & Local Storage, and Contact Channels for the Data Protection Officer (DPO).
  - **Styling (`legal.css`)**:
    - Consistent with brand design tokens, featuring document switcher pill tabs (`[ Terms of Service ]` / `[ Privacy Policy ]`), sticky Table of Contents sidebar, styled callouts, responsive tables, and contact card.
  - **Site-wide Integration**:
    - Updated all placeholder `#` links and inline alerts in footers across `frontend/index.html`, `pages/auth/login.html`, `pages/properties/property-detail.html`, `pages/properties/Liora.html`, and `pages/properties/Airmen.html`.

---

### 8. Registration Legal Back Navigation & Form Draft Persistence
- **User Prompt:** *"when i click this and i click back on mouse or keyboard, there should be a go back to registration page when i click back"*
- **Problem Diagnosis:**
  - The registration checkbox links had `target="_blank"`, opening legal pages in a new browser tab with an empty history stack.
  - Consequently, hardware mouse back buttons (Button 4 / Back), keyboard shortcuts (`Alt + Left Arrow`, `Backspace`), and browser back buttons did not return to the registration form.
- **Resolution & Implementation:**
  1. **Same-Tab Navigation**: Removed `target="_blank"` on legal links in `frontend/pages/auth/register.html` and added `?from=register`.
  2. **Form Draft Preservation (`register.js`)**:
     - Added real-time draft caching in `sessionStorage` (`urbanscope_register_draft`).
     - Automatically saves `fullname`, `phone`, `email`, and `terms` checkbox state as the user types and whenever legal links are clicked.
     - Automatically restores all fields upon navigating back so user data is never lost.
     - Clears the draft upon successful account creation.
  3. **Contextual Back Button & Controller (`legal.js` & `legal.css`)**:
     - Added `frontend/pages/legal/legal.js` and styled `.legal-back-btn` inside the hero banner.
     - Dynamically titles the button **"Back to Registration"** when coming from `register.html`.
     - Supports keyboard back shortcuts (`Alt + Left Arrow` and `Backspace` outside form inputs).

### 9. Google Identity Services (OAuth 2.0) Authentication
- **User Prompt:** *"add google authentication"*
- **Rationale & Implementation:**
  - Replaced placeholder `alert()` handlers and the legacy `google_auth.php` redirect on `login.html` ("Continue with Google") and `register.html` ("Sign up with Google") with real Google Identity Services (OAuth 2.0) authentication.
  - **Backend Verification & Config (`backend/auth.py`, `backend/app.py`, `backend/models.py`):**
    - Added zero-dependency `.env` file support (`.env.example` template provided) for `GOOGLE_CLIENT_ID`, activated local git-ignored `.env`, and configured static Web Client ID fallback with `isLocalDevHost()` guard in `supabase.js` / `api.js` so Google Sign-In works across FastAPI (`:8000`), Live Server (`:5500`), and HTTPS Vercel deployments without probing `127.0.0.1:8000` on remote hosts.
    - Added `GET /api/auth/google/config` and `POST /api/auth/google`, validating tokens against Google's `oauth2.googleapis.com/tokeninfo` and `www.googleapis.com/oauth2/v3/userinfo` endpoints with strict `GOOGLE_CLIENT_ID` audience verification and `email_verified` enforcement.
  - **Database & Cloud Sync (`backend/database.py`, `supabase.js`, `api.js`):**
    - Added non-destructive `google_id` column migration and partial unique index `idx_users_google_id` to SQLite `users`.
    - Automatically creates new client accounts or links `google_id` to existing accounts while preserving passwords, RBAC roles (`user`, `admin`, `superadmin`), and custom admin avatars, and syncs verified users to Supabase Cloud (`users` table).
  - **UI & Session Polish (`auth.js`, `auth.css`, `session.js`, `session.css`):**
    - Automatically normalizes `http://127.0.0.1:<port>` to `http://localhost:<port>` on auth pages since Google Cloud Console rejects raw IP addresses in Authorized JavaScript origins.
    - Preloads Google OAuth config on page load so `requestAccessToken` runs synchronously on click without triggering browser popup blockers.
    - Displays clean inline status/setup banners instead of blocking `alert()` dialogs, and renders Google profile pictures inside `.profile-avatar` with fallback to user initials.

### 10. Client Inquiry History (Lifecycle Management: Modify, Cancel, Delete)
- **User Prompt:** *"add a inquiry history here where they can cancel/delete or modified"*
- **Rationale & Implementation:**
  - Clients needed full transparency and control over their inquiries and consultation requests directly from the user profile dropdown menu.
  - **Navigation Integration (`session.js`, `session.css`, `inquiry.html`):**
    - Added **"Inquiry History"** to the profile menu (`.profile-dropdown`) across the entire website between "Submit an Inquiry" and "Sign Out".
    - Added "Inquiry History" to the mobile navigation drawer (`.mobile-drawer-user`) for logged-in clients on small screens.
    - Added a direct pill button `Inquiry History` in the page header of `pages/inquiry/inquiry.html`.
  - **Inquiry History Hub (`frontend/pages/inquiry/history.html`, `history.css`, `history.js`):**
    - Protected route requiring authentication (`<html data-require-auth>`).
    - Responsive header with summary stats pills: Total Inquiries, Under Review, Scheduled, and Cancelled.
    - Segmented filter tabs (`All`, `Under Review`, `Scheduled`, `Contacted`, `Cancelled`) and real-time search input filtering by property, keyword, phone, or date.
    - **Modify Inquiry Modal (`#modifyModal`)**: Allows clients to edit their inquiry message, preferred viewing schedule, contact phone number, or consultation topic.
    - **Cancel Inquiry Modal (`#cancelModal`)**: Gives clients the ability to cancel an active request, marking status as `Cancelled` and notifying the team.
    - **Delete Inquiry Modal (`#deleteModal`)**: Prompts confirmation for permanent removal from the client's records.
    - Toast feedback notifications (`#toastNotice`) with non-intrusive alerts.
  - **Backend API & Authorization (`backend/app.py`, `backend/models.py`, `supabase.js`, `api.js`):**
    - Added `GET /api/inquiries/my`: Returns inquiries matching the authenticated client session or email parameter.
    - Added `PUT /api/inquiries/{id}` & `PATCH /api/inquiries/{id}`: Validates client ownership (`client_email`) or admin privilege before allowing updates.
    - Added `POST /api/inquiries/{id}/cancel`: Marks inquiry status as `Cancelled`.
    - Added `DELETE /api/inquiries/{id}`: Validates ownership before permanently deleting from SQLite.
    - Implemented `apiGetMyInquiries`, `apiUpdateMyInquiry`, `apiCancelMyInquiry`, and `apiDeleteMyInquiry` in both `supabase.js` and `api.js`.

---

### 11. Superadmin Topbar UI Isolation & Duplicate Menu Artifact Fix
- **User Prompt:** *"fix this ui in superadmin"* (accompanied by screenshot showing duplicate unstyled client profile chip `[ UCUrbanscope v ]` next to the official superadmin badge).
- **Diagnosis:**
  - `frontend/shared/js/session.js` had a broad fallback selector `document.querySelector('.nav-acts') || document.querySelector('.topbar-right')` designed for client navigation.
  - When loaded inside `frontend/pages/superadmin/dashboard.html` and `frontend/pages/admin/propertylist.html`, `session.js` matched `.sa-topbar-right.topbar-right` and injected the generic client profile dropdown (`#profileMenu`, "Home", "Submit an Inquiry", "Inquiry History", "Sign Out") next to the dedicated Superadmin profile badge (`#saProfileDropdownBtn`).
  - Because `session.css` is not loaded in the superadmin portal, the injected client dropdown appeared as an unstyled raw button and disrupted the topbar layout.
- **Resolution:**
  - Added an admin and superadmin route guard in `session.js` (`renderNavProfile` and `initMobileNav`) checking `path.includes('/pages/admin/') || path.includes('/pages/superadmin/')` to immediately abort client DOM injection.
  - Narrowed target element selection in `session.js` specifically to client navigation containers (`.navbar .nav-acts, .inquiry-topbar .nav-acts, .history-topbar .nav-acts, .nav-acts`).
  - Removed unnecessary `<script src="../../shared/js/session.js"></script>` tags from `pages/superadmin/dashboard.html` and `pages/admin/propertylist.html`.
  - Superadmin console now renders exclusively its dedicated `SA` avatar circle, `ROOT SUPERADMIN` role badge, and `#saDropdownMenu`.

---

### 12. Inquiry Submission UI Modal & Loading Feedback
- **User Prompt:** *"add ui when submiting a inquiry"* (accompanied by screenshot of native browser `alert(...)` displaying submission confirmation).
- **Diagnosis:**
  - `submitInquiry()` in `inquiry.js` previously executed a native synchronous `alert(...)` upon successful submission and immediately redirected to `../../index.html`.
  - On submission errors, it also triggered a native `alert('Submission error: ...')`.
  - Submit button lacked a loading feedback spinner, permitting duplicate clicks.
- **Resolution:**
  - Designed and built `#inquirySuccessModal` in `frontend/pages/inquiry/inquiry.html`:
    - Animated emerald checkmark badge (`.success-icon-badge`) with pulse ring animation (`@keyframes successPulse`).
    - Subject/topic recap, `Under Review` status pill, and schedule box (displaying date and time slot when specified).
    - Client contact person, email, and phone metadata recap card.
    - Action buttons: "View in Inquiry History" (linking to `history.html`), "Submit Another" (clears message/schedule and closes modal), and "Back to Home".
    - Clean dismiss triggers: Close button (X), backdrop click, and Escape key.
    - Centered precisely across zoomed viewports (`zoom: 1.25`) by replacing `100vw/100vh` with `position: fixed; inset: 0; width: 100%; height: 100%; margin: auto; z-index: 9999;`.
  - Submit button loading spinner (`.btn-spinner`) with "Sending Request..." state and opacity reduction to prevent duplicate submissions.
  - Replaced error alerts with an animated slide-up toast notification (`#toastNotice`).

---

### 13. Idempotent Supabase Schema Migration (Fix for Supabase Preview Check)
- **User Prompt:** *"why theres a error here"* (accompanied by GitHub Checks screenshot showing `ERROR: relation "users" already exists (SQLSTATE 42P07)` on `Supabase Preview`).
- **Diagnosis:**
  - After updating `project_id = "vfspjuqymfbagesjxjmc"` in `supabase/config.toml`, Supabase successfully recognized the remote project and attempted to run automated migrations on an ephemeral preview branch.
  - Because tables had already been created previously in the base Supabase instance (via SQL Editor), running `supabase/migrations/20261028000000_initial_schema.sql` failed at statement 8 with `relation "users" already exists`.
  - Non-idempotent `CREATE TABLE`, `CREATE TRIGGER`, and `CREATE POLICY` statements caused Postgres to fail immediately whenever an object already existed.
- **Resolution:**
  - Added `IF NOT EXISTS` to all 12 table creation statements (`users`, `property_types`, `properties`, `property_images`, `property_features`, `saved_properties`, `inquiries`, `inquiry_documents`, `inquiry_status_history`, `appointments`, `testimonials`, `notifications`).
  - Added `DROP TRIGGER IF EXISTS ... ON ...` guards before each `CREATE TRIGGER` statement.
  - Added `DROP POLICY IF EXISTS ... ON ...` guards before each `CREATE POLICY` statement.
  - Enables Supabase Preview to run the migration safely without crashing when tables or policies are already present.

---

### 14. Complete Removal of Dark Mode Feature
- **User Prompt:** *"never mind i change my mind, completely remove the dark mode feature"*
- **Rationale & Implementation:**
  - Removed the entire dark mode implementation per user instructions.
  - Deleted `frontend/shared/css/theme.css` and `frontend/shared/js/theme.js`.
  - Removed all `<link rel="stylesheet" href="...shared/css/theme.css">` and `<script src="...shared/js/theme.js"></script>` tags across all 20 HTML pages.
  - Verified zero remaining `themeToggleBtn`, `theme.css`, `theme.js`, or `data-theme` references across the entire repository.
  - Retained the general runtime stability fix in `frontend/pages/admin/add-property.js` (`inquiriesToggle`, `inquiriesGroup`, `propertyForm`, `propertyImages`, `imagePreview`, `selectedFiles`), eliminating uncaught `ReferenceError`s.

---

### 15. Repository Organization & Modular Backend Routers
- **User Prompt:** *"do you think this repository folder is good, can you organize it, do whatever you want"*
- **Rationale & Implementation:**
  - Removed the unfinished, unwired `next-app/` Next.js + Prisma directory and cleaned obsolete Next.js entries from `.gitignore` and `.vercelignore`.
  - Refactored `backend/app.py` (1,730 lines) into a slim FastAPI assembler (`backend/app.py`), RBAC navigation middleware (`backend/middleware.py`), and domain-focused routers under `backend/routers/` (`system.py`, `auth.py`, `properties.py`, `inquiries.py`, `superadmin.py`, `web.py`).
  - Verified 100% byte-for-byte OpenAPI specification parity and live HTTP route/redirect/RBAC parity with `run.py`.

---

### 16. Complete Rebranding & Legacy Brokerage Standardization
- **User Prompt:** Systematic codebase audit to remove all legacy brokerage ("CD Miranda") references.
- **Rationale & Implementation:**
  - Removed all legacy brokerage references across public HTML (`index.html`, `pages/auth/login.html`, `pages/auth/register.html`, `pages/legal/terms.html`, `pages/legal/privacy.html`), admin profile settings (`pages/admin/profile.html`, `pages/admin/profile.js`), client/API gateways (`index.js`, `shared/js/supabase.js`, `shared/js/api.js`), FastAPI backend (`run.py`, `backend/app.py`, `backend/models.py`, `backend/database.py`), SQL seeds (`backend/supabase_schema.sql`, `supabase/seed.sql`), and documentation (`AGENTS.md`, `DATABASE.md`, `CHANGELOG.md`), standardizing default brokerage/platform branding to **UrbanScope** / **Miriam Lobren Real Estate**.
  - Added idempotent migration `supabase/migrations/20261102010000_update_default_brokerage.sql` (preserving historical applied migrations 0001 and 0002 per §Safety Rules) and runtime normalization in `init_db()` and frontend profile loaders so stale `localStorage` or database rows automatically resolve to `'UrbanScope'`.

---

### 17. Inquiry Submission Modal & UX Refinements
- **User Prompt:** *"in submit inquiry, remove the "back to home" in the bottom right, just add the back arrow on the upper left. only the view in inquiry history and submit another on the bottom. also add a "youll receive a response via email within 48 hours (pls check spam/junk)"*
- **User Prompt:** *"remove the gold shade gradient here"*
- **Rationale & Implementation:**
  - In `frontend/pages/inquiry/inquiry.html` and `inquiry.css`:
    - Removed the redundant bottom-right "Back to Home" button from the modal footer.
    - Added a dedicated circular back arrow button (`#modalBackHomeBtn`) in the top-left corner of the modal header, linking directly back to `../../index.html`.
    - Added a clear SLA notice card: `"You'll receive a response via email within 48 hours (pls check spam/junk)."`
    - Modal actions in the footer now cleanly consist of only two buttons: `"View in Inquiry History"` (`pages/inquiry/history.html`) and `"Submit Another Inquiry"` (`#submitAnotherBtn`).
    - Stripped out all lingering gold gradients and shadows in favor of the consistent emerald/dark green design tokens (`var(--dark-green)` and `var(--accent-green)`).

---

### 18. Inquiry History Renaming & Admin Approval Workflow
- **User Prompt:** *"remove everything that has "my inquiry history" it should be only inquiry history"*
- **User Prompt:** Admin approval workflow for inquiries.
- **Rationale & Implementation:**
  - Renamed all occurrences of `"My Inquiry History"` across the application (navbar profile dropdown, topbar links, modal links, and mobile drawer) to `"Inquiry History"`.
  - Added an end-to-end admin approval workflow:
    - On the Admin Dashboard (`pages/admin/dashboard.html`), added an **"Approve Inquiry"** action button (`.btn-modal-approve`) inside the Recent Inquiries detail modal.
    - On the Admin Clients page (`pages/admin/clients.html`), updated the inquiry view modal and inline table select to support instant approval (`apiUpdateInquiryStatus`).
    - Backend updates synchronize across SQLite (`UPDATE inquiries SET status = 'Approved'`), Supabase Cloud, and client `localStorage`.
    - Client Inquiry History page (`pages/inquiry/history.html`): Added a distinct emerald status badge (`.status-approved`) and an approval banner (`.approved-banner`) acknowledging approval from agent Miriam Lobren.
    - Real-time client sync: Added event listeners for `storage`, `inquiryStatusChanged`, `inquiriesUpdated`, and `visibilitychange` in `history.js`, so when an admin approves an inquiry in another tab or window, the client's history list automatically updates in real-time.

---

### 19. Lead Agent Professional Title Dynamic Synchronization
- **User Prompt:** *"where can i change this licensed realestate broker agent"*
- **User Prompt:** *"when i change the professional title role on admin, it should also change on the home page"*
- **User Prompt:** *"it doesnt change the professional title role on the homepage"*
- **Rationale & Implementation:**
  - Diagnosed why updating the professional title in Admin Profile (`pages/admin/profile.html`) failed to immediately reflect on the public homepage:
    - Frontend cached stale placeholders (`'Licensed Real Estate Broker / Agent'`).
    - Background synchronization needed to prioritize active server titles and dynamic lead agent fetch.
  - Implemented dynamic lead agent profile loading:
    - Added `apiGetLeadAgentProfile()` in `frontend/shared/js/supabase.js` and `frontend/shared/js/api.js`.
    - In `frontend/index.js`, dynamically updates `#navAgentName`, `#navAgentTitle` (uppercase title), `#aboutAgentName`, `#aboutAgentRoleText` (lowercase role), `#aboutAgentPhoto` (alt text), document tab title, and footer role references.
    - Added multi-tab sync via `storage` and `urbanscope:profileUpdated` events.
    - Added atomic migration `supabase/migrations/20261102030000_update_default_user_title.sql` to normalize default title in Supabase to `'Real Estate Agent'`.

---

### 20. Supabase Migrations as Git History Standard
- **User Prompt:** *"treat supabase migrations like git history, each logical chnage or schema modification should its own seperate migration file"*
- **Rationale & Implementation:**
  - Formalized repository architectural rule in `AGENTS.md` and `DATABASE.md`: Supabase migrations must strictly mirror Git commit history.
  - Every logical schema modification, column addition, constraint update, or data normalization must be placed in its own separate, atomic migration file (`supabase/migrations/YYYYMMDDHHMMSS_<feature_name>.sql`).
  - Added timestamped atomic migrations:
    - `20261102020000_expand_inquiry_status_workflow.sql`: Expands inquiry status check constraint to include `'Approved'`.
    - `20261102030000_update_default_user_title.sql`: Normalizes default user title to `'Real Estate Agent'`.

---

### 21. Topbar Brand & Typography Harmonization
- **User Prompt:** Visual discrepancies between Submit Inquiry (`inquiry.html`) and Inquiry History (`history.html`) topbars.
- **Rationale & Implementation:**
  - Harmonized `.history-topbar` and `.app-brand` in `history.css` with `inquiry.css`:
    - Brand Logo: Fixed image dimensions to `48px × 42px` (`object-fit: contain`) on desktop and `36px × 32px` on mobile screens.
    - Agent Name (`<strong>Miriam Lobren</strong>`): Sized to `18px`, `font-weight: 700`, `letter-spacing: 1.2px`, and `var(--dark-green)`.
    - Professional Title (`<small>REAL ESTATE AGENT</small>`): Sized to `10px`, `font-weight: 700`, `letter-spacing: 1.8px`, and `var(--accent-green)`.
    - Matched topbar height (`80px`), box shadow, and `.go-back-btn` styling.
    - Added `applyAgentBranding()` in `frontend/shared/js/session.js` to dynamically update `.app-brand strong` and `.app-brand small` across all pages from live lead agent profile data.

---

### 22. Admin Notification Scope Isolation (Strict Exclusion of Admin Self-Approval Actions)
- **User Prompt:** *"in admin page, this doesnt supposed to notify when i approved inquiry. it hsould be only notify when new inquiry has been submitted"*
- **Rationale & Implementation:**
  - When an admin approved an inquiry, `buildNotificationItems()` previously generated an admin notification item with `type: 'approved'` and timestamp anchored to `now` (`updated_at`), causing the admin's own topbar bell badge to display `(1)` and showing entries like `"Inquiry INQ-2026-0036 approved • Just now"`.
  - Approval notifications belong exclusively to the **client**. Administrators must never be notified about actions they themselves just performed.
  - In `frontend/pages/admin/admin-shell.js`:
    - Removed `isApproved` and `isCompleted` branches from `buildNotificationItems()`.
    - Anchored non-cancelled inquiry notifications strictly to their original submission timestamp (`created_at`), never `updated_at`.
    - Strictly filtered out `approved` and `completed` events from `adminEvents` and local storage caches (`urbanscope_admin_event_notifs`).
    - Guarded `unreadCount` and toast dispatch so approvals never increment the badge or trigger chimes/toasts for the admin.
  - In `frontend/pages/admin/dashboard.js`, `clients.js`, `supabase.js`, and `api.js`:
    - Updated inquiry approval triggers to immediately mark the inquiry ID as read in `admin_notifs_read_ids`.
  - In `backend/routers/inquiries.py`:
    - Recorded `new_inquiry` notifications for the admin on client submission.
    - Marked admin notifications as read and seen when an inquiry transitions to `Approved`.

---

### 23. Admin Self Password Management & Server Restart Persistence
- **User Prompt:** *"is it possible to manually chnage the password of admin on its own"*
- **Rationale & Implementation:**
  - Administrators can change their own password directly from the Profile & Security Settings page (`/pages/admin/profile.html`) under the "Change Password" section.
  - Resolved `init_db()` in `backend/database.py` which was previously resetting existing users' `password_hash` back to seed credentials on every server startup or reload. Added `if not existing[1]:` check to guarantee password updates persist permanently across server restarts.
  - Enhanced `PUT /api/admin/password` in `backend/routers/auth.py` and `PasswordChangeRequest` in `backend/models.py` with fallback account resolution and session credentials.
  - Verified end-to-end update flow, PBKDF2 hashing, and immediate login synchronization.

---

### 24. Cross-Device & Mobile Password Synchronization
- **User Prompt:** *"the changing password doesnt work on other device or phone it only work on my laptop, fix this"*
- **Rationale & Implementation:**
  - Resolved `ReferenceError: userId is not defined` bug in `supabase.js` and `api.js` which caused crashes on mobile/cloud environments where local FastAPI was unreachable.
  - Replaced hardcoded `127.0.0.1:8000` with dynamic host resolution (`http://${location.hostname}:8000/api`) with HTTPS safety checks.
  - Seeded `admin.realestate@gmail.com` into Supabase Cloud `users` table and added dynamic upsert logic (`POST` fallback) if missing.
  - Implemented two-way password sync between SQLite and Supabase Cloud: updates from phone update Supabase Cloud and auto-sync into SQLite upon login, while updates from laptop push PBKDF2 salt-hashes directly to Supabase Cloud.
  - Bound `run.py` default host to `0.0.0.0` so other devices on the same Wi-Fi/LAN can reach the server.

---

### 25. Admin Password Visibility Toggle (Show / Hide Password)
- **User Prompt:** *"add here in the admin page settings where they can see the password they want to change"*
- **Rationale & Implementation:**
  - Administrators needed the ability to visually verify and review passwords when typing them into the "Change Password" form on `/pages/admin/profile.html`.
  - Wrapped `currentPassword`, `newPassword`, and `confirmPassword` inputs inside `.password-input-wrapper` with `padding-right: 42px`.
  - Added `.password-toggle-btn` buttons containing accessible SVG eye icons.
  - Clicking an eye toggle dynamically toggles the input between `type="password"` and `type="text"` while swapping between eye-open (`Show password`) and eye-slashed (`Hide password`) icons.
  - Added automatic reset on form submission to restore masked password states.

---

### 26. Complete Invalidation of Old Password on Admin Login
- **User Prompt:** *"i can still use the old password on admin after i change it, it should be not be able to use and only the password i set to new should be able to log in in the admin, the old one should not be able"*
- **Rationale & Implementation:**
  - Administrators who updated their password discovered they could still log in using the old default demo password or previous password.
  - Eliminated legacy demo credential fallbacks in `apiSignIn` (`frontend/shared/js/supabase.js` and `api.js`) where legacy hardcoded staff fallbacks were overriding failed hash checks.
  - Fixed `apiSignIn` Step 1: When local FastAPI returns HTTP 401 Unauthorized, execution halts immediately with `{ success: false, error: 'Invalid email or password.' }` without falling through to offline demo fallbacks.
  - Fixed `apiSignIn` Step 2 (Supabase Cloud): Enforces that if `remoteUser.password_hash` exists, authentication is determined strictly by `verifyPBKDF2(password, storedHash)`. Default seed passwords are never checked when a user password hash is present.
  - Fixed `apiSignIn` Step 3 (Offline fallback): Checks `const effectiveAdminPass = locallyUpdated || activePass;`. If set, only that specific updated password is valid, rejecting the old password.
  - Enhanced `backend/routers/auth.py` with `sync_latest_password_from_supabase(clean_email)`: On login for administrative accounts, the backend proactively synchronizes the latest password hash from Supabase Cloud into local SQLite before validating credentials, ensuring passwords changed on mobile phones immediately invalidate the old password on laptops and local servers.
  - Enhanced `update_user_password`: Checks Supabase Cloud if the current password was updated remotely before rejecting with HTTP 400.
  - Verified with automated tests that entering the old password (`realestate2026`) returns HTTP 401 Unauthorized / `Incorrect email or password`, completely preventing sign-in, while only the newly set password authenticates successfully.

---

### 27. Registration Mandatory Scroll-to-Accept Terms of Service Modal
- **User Prompt:** *"in registration page, when they click the i agree to terms of service, it should pop up and they are required to scroll and click the i agree before continue to register"*
- **Rationale & Implementation:**
  - Built an interactive agreement modal (`#termsModalOverlay`) in `frontend/pages/auth/register.html` containing **Part I: Terms of Service** (RA 9646 / RESA) and **Part II: Privacy Policy** (RA 10173 / DPA).
  - Clicking the `"I agree to the Terms of Service and Privacy Policy"` checkbox (`#terms`), label (`#termsLabel`), or inline links (`#openTermsLink`, `#openPrivacyLink`) intercepts immediate checking/navigation and opens the popup modal.
  - Added scroll tracking (`evaluateTermsScroll()` in `register.js`) with a live reading progress bar (`#termsScrollBar`) and status banner (`#termsScrollHint`).
  - Kept the **I Agree** button (`#acceptTermsBtn`) locked (`disabled`) until the user scrolls to the bottom of the agreement (`scrollHeight - scrollTop - clientHeight <= 16`).
  - Clicking **I Agree** checks `#terms`, applies `.is-accepted` styling, closes the modal, and focuses **Create Account**; closing early or clicking **Cancel** leaves `#terms` unchecked, and attempting form submission without accepting automatically opens the modal.

---

### 23. Superadmin Console Users & RBAC Roles Cloud Fix (`Failed to fetch`)
- **User Prompt:** *"fix this error in user and rbac on superadmin page"*
- **Rationale & Implementation:**
  - Replaced hardcoded `http://127.0.0.1:8000/api` requests in `frontend/pages/superadmin/dashboard.js` with dual-tier gateway methods in `frontend/shared/js/supabase.js` and `frontend/shared/js/api.js` (`apiGetSuperadminOverview`, `apiGetSuperadminUsers`, `apiSuperadminCreateUser`, `apiSuperadminUpdateUser`, `apiSuperadminUpdateUserRole`, `apiSuperadminDeleteUser`, `apiRunSuperadminIntegrityCheck`) guarded by `isLocalBackendReachableHost()` so HTTPS/Vercel deployments connect directly to Supabase Cloud without loopback network errors.
  - Normalized `'client'` and `'user'` account roles across Superadmin table badges, role filters, edit modals, and SQLite sync.
  - Added atomic idempotent Supabase migration `supabase/migrations/20261103231500_allow_delete_users_rls.sql` granting `DELETE` RLS policy on `users`, with an automatic soft-delete `PATCH` fallback before migration push.
  - Updated `backend/routers/superadmin.py` to preserve Superadmin-assigned `'admin'` roles after `trg_user_role_insert` and synchronize Superadmin CRUD operations with Supabase Cloud.

---

### 24. Mandatory Terms of Service & Privacy Policy Gate on Google OAuth Registration
- **User Prompt:** *"when im registering using google oauth, it there should still be a needed for terms of condition and privacy to be approve or check"*
- **Rationale & Implementation:**
  - Intercepted clicks on **Sign up with Google** (`#googleSignup`) in `frontend/pages/auth/register.js` (`ensureTermsAcceptedForGoogleSignup` / `window.urbanscopeCheckRegisterTermsForGoogle`) and `frontend/pages/auth/auth.js` (`attachGoogleButton`) whenever the Terms of Service & Privacy Policy checkbox (`#terms`) has not yet been scrolled and accepted.
  - Clicking **Sign up with Google** without prior acceptance opens `#termsModalOverlay` with contextual guidance (*"Please scroll to the bottom and click 'I Agree' before signing up with Google"*).
  - Once scrolled to the bottom, clicking **I Agree** (`#acceptTermsBtn`) checks `#terms` and immediately launches the Google OAuth account picker within the user gesture; cancelling or closing early leaves `#terms` unchecked without opening Google OAuth.

---

| Component | Test Performed | Result |
| :--- | :--- | :--- |
| **HTTP Routing** | `curl -s -w "%{http_code}" http://127.0.0.1:8000/pages/inquiry/history.html` | `200 OK` |
| **HTTP Routing** | `curl -s -w "%{http_code}" http://127.0.0.1:8000/pages/inquiry/history.css` | `200 OK` |
| **HTTP Routing** | `curl -s -w "%{http_code}" http://127.0.0.1:8000/pages/inquiry/history.js` | `200 OK` |
| **Inquiry Creation** | `POST /api/inquiries` payload validation & insertion | `200 OK` (ID generated) |
| **My Inquiries API** | `GET /api/inquiries/my?email=...` email filter | `200 OK` (list returned) |
| **Inquiry Modification** | `PUT /api/inquiries/{id}` updates message & phone | `200 OK` (verified in DB) |
| **Inquiry Cancellation** | `POST /api/inquiries/{id}/cancel` status set to `Cancelled` | `200 OK` (status updated) |
| **Inquiry Approval API** | `PUT /api/inquiries/{id}` status updated to `Approved` | `200 OK` (status updated) |
| **Ownership Security** | Cross-client modification rejection without matching email/token | `403 Forbidden` |
| **Lead Agent Profile API**| `GET /api/agent/profile` public unauthenticated access | `200 OK` (returns title, name, phone, email) |
| **Profile Title Dynamic Sync**| Admin updates title -> verifies homepage `#navAgentTitle` and `#aboutAgentRoleText` update | Verified in real-time |
| **HTTP Routing** | `curl -s -w "%{http_code}" http://127.0.0.1:8000/pages/legal/terms.html` | `200 OK` |
| **HTTP Routing** | `curl -s -w "%{http_code}" http://127.0.0.1:8000/pages/legal/privacy.html` | `200 OK` |
| **Link Integrity** | Verified no remaining dead `#` links in footers and forms | Verified |
| **Link Targets** | Verified no `target="_blank"` on registration legal links | Verified |
| **Draft Caching** | Verified `sessionStorage` key `urbanscope_register_draft` saving & restoring | Verified |
| **RBAC Security** | Server-side `rbac_admin_guard_middleware` active on `/pages/admin/*` and `/pages/superadmin/*` | Verified |
| **Brand Harmonization** | Brand logo and typography pixel match between `inquiry.html` and `history.html` | Verified |
| **Old Password Rejection** | Tested `POST /api/auth/login` and `apiSignIn` with old demo password | `401 Unauthorized` / Rejected |
| **New Password Acceptance** | Tested `POST /api/auth/login` and `apiSignIn` with newly updated password | `200 OK` / Authenticated |

