# CAMFIX

Campus maintenance issue reporting, rule-based triage, dispatch tracking, and verified repair resolution.

## Screenshots

No real screenshots have been captured yet. Add screenshots to `docs/screenshots/` once captured from a running instance:

- `docs/screenshots/home.png` - Landing page (placeholder)
- `docs/screenshots/student-dashboard.png` - Student portal and report modal (placeholder)
- `docs/screenshots/control-desk.png` - Maintenance control desk and SLA filters (placeholder)
- `docs/screenshots/issue-detail.png` - Issue details, proof comparison, and audit trail (placeholder)
- `docs/screenshots/campus-map.png` - Campus distribution map (placeholder)

## Problem

Campus infrastructure issues (projectors, electrical panels, plumbing leaks, HVAC, washrooms) are often reported through scattered emails or chat messages, causing missing room details, duplicate tickets, slow escalation of safety hazards, and no proof that repairs were actually completed.

## Features

- **Role-based access (`STUDENT`, `MAINTENANCE`, `ADMIN`)**: Public signup always creates `STUDENT`. Only an authenticated `ADMIN` (`POST /api/users`) or seed script can create staff/admin accounts. Strict ownership checks ensure students only access and verify their own issues.
- **Asset QR lookup**: Scan QR codes via browser camera (`html5-qrcode`) or select/type an Asset ID to pre-fill building, floor, room, and category.
- **Explainable priority engine**: Safety keywords and `Safety` category escalate immediately to `CRITICAL` with a stored `priority_reason`.
- **Auto-assignment & SLA tracking**: Routes categories to specialty teams and computes SLA deadlines from `sla_rules`.
- **Duplicate detection**: Links repeat reports for the same active asset or same room + category within 24 hours.
- **Verified resolution loop**: Technicians upload JPEG/PNG/WEBP proof (magic-byte validated, max 5 MB) or attach an `https://` link; issues enter `AWAITING_VERIFICATION` until the student confirms (`CLOSED`) or reopens with a reason (`REOPENED`).
- **Campus distribution map**: Shows building/floor/room active counts while hiding other students' issue details from `STUDENT` users.
- **Hardened security**: Startup `JWT_SECRET` strength check, `HS256` pinning, `helmet` CSP/headers, restricted CORS, rate limiting, `1mb` body limit, centralized input validation, and normalized errors.
- **Demo mode safeguard**: Demo accounts seed only when `DEMO_MODE=true`; demo `ADMIN` requires a private `DEMO_ADMIN_PASSWORD`; the UI displays `Demo environment - Do not enter real information.`

## Tech Stack

- **Backend**: Node.js 22 (20+ supported), Express 5, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `multer`, `qrcode`, `dotenv`
- **Database**: PostgreSQL 16+ (production, Docker, CI) with SQLite (`sqlite`, `sqlite3`) fallback for local development
- **Frontend**: Vanilla HTML, CSS, JavaScript SPA (no build step), `html5-qrcode`
- **Testing & CI**: Node built-in test runner (`node --test`), Docker / Docker Compose, GitHub Actions

## Architecture

```mermaid
flowchart LR
  Browser["Browser SPA (frontend/)"] -->|"Bearer JWT"| App["Express 5 (backend/src/app.js)"]
  App --> Security["Helmet + CORS + Rate Limit"]
  Security --> Routes["Routes -> Controllers"]
  Routes --> Services["Services & Rule Engines"]
  Services --> DB["db.js (PostgreSQL / SQLite)"]
  Routes --> Uploads["backend/uploads (JPEG/PNG/WEBP, nosniff)"]
```

See [`docs/architecture.md`](docs/architecture.md) for the folder layout, ER diagram, and rule engine details, [`docs/api.md`](docs/api.md) for endpoints, and [`INTERVIEW.md`](INTERVIEW.md) for design decisions and Q&A.

## Setup

### Local Development

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env` from `.env.example` and generate a strong `JWT_SECRET` (minimum 32 chars; startup fails if missing, short, or placeholder):

   ```bash
   cp .env.example .env
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

3. Optional: to seed demo accounts locally, set `DEMO_MODE=true`, `DEMO_USER_PASSWORD` (min 8 chars), and `DEMO_ADMIN_PASSWORD` (min 8 chars; never use a public password for admin).

4. Start the server:

   ```bash
   npm start
   ```

   Open `http://localhost:3000`. Leave `DATABASE_URL` and `PGPASSWORD` blank for local SQLite, or configure PostgreSQL to use Postgres directly.

### Docker Compose (App + PostgreSQL)

1. Copy `.env.example` to `.env` and set `JWT_SECRET`, `PGPASSWORD`, and `ALLOWED_ORIGINS` (keep `DEMO_MODE=false` for real deployments).
2. Build and run:

   ```bash
   docker compose up -d --build
   curl http://localhost:3000/api/health
   ```

## Tests

```bash
npm run check   # JS syntax check across backend/src, backend/database, backend/tests, frontend/src
npm test        # Unit & integration tests (Node built-in test runner)
```

To run integration tests against PostgreSQL:

```bash
TEST_DATABASE_URL=postgres://camfix:password@127.0.0.1:5432/camfix_test npm test
```

GitHub Actions (`.github/workflows/ci.yml`) runs syntax checks, SQLite tests, PostgreSQL 16 integration tests, and a Docker image build.

## Limitations

- **No live deployment or real screenshots yet**: The app is configured for Docker and managed Node + PostgreSQL hosts, but no public URL is deployed and screenshots in `docs/screenshots/` are placeholders.
- **Local disk uploads**: Uploaded images and generated QR PNGs are written to `backend/uploads/`; use object storage (S3/GCS) before scaling horizontally.
- **In-memory rate limiting**: `express-rate-limit` resets on restart and is not shared across multiple instances; use Redis for multi-instance deployments.
- **CSP inline handlers**: Inline `onclick` attributes and styles remain in the vanilla SPA, so CSP permits `'unsafe-inline'` for `script-src-attr` and `style-src`.
- **Stateless JWT auth**: No refresh tokens or revocation list yet (`HS256`, default 24h expiry).
- **Dynamic SLA checks only**: Breaches are calculated on API requests rather than pushed by a background cron worker.
- **Unused optional table**: `issue_images` exists in `schema.sql` for future multi-photo support; single before/after image columns on `issues` are currently used.
- **Admin UI coverage**: Creating staff/admin users (`POST /api/users`) and manual assignment (`POST /api/assignments`) are exposed via API only.
- **No browser E2E tests**: Automated coverage currently focuses on unit and full API integration tests.
- **Known dependency audit notice**: `npm audit` reports `1 high severity vulnerability` in transitive package `tar` (from `sqlite3` build tooling); runtime dependencies (`proxy-addr`, `body-parser`, `multer`, `qs`, `semver`, `undici`) were patched via `npm audit fix`.
