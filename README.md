# CAMFIX

CAMFIX is a campus infrastructure maintenance and issue resolution web application built with Node.js, Express 5, vanilla HTML/CSS/JavaScript, and PostgreSQL (with SQLite fallback for local development).

> **Demo notice:** When running with `DEMO_MODE=true`, the UI displays a banner warning users: **Do not enter real information.**

## Problem

Campus facilities (projectors, electrical panels, HVAC units, plumbing, washrooms) break regularly, and reporting them via scattered emails or messages leads to:

- Missing location details (building, floor, room, asset).
- Duplicate reports for the same broken asset.
- Safety hazards sitting in the same queue as cosmetic issues.
- No auditable proof that a repair was actually completed and verified.

CAMFIX solves this with a single reporting, triage, dispatch, and verification workflow.

## Key Features

- **Role-based portals (`STUDENT`, `MAINTENANCE`, `ADMIN`)**:
  - Public signup always creates a `STUDENT` account.
  - `MAINTENANCE` and `ADMIN` accounts can only be created by an authenticated `ADMIN` (`POST /api/users`) or the seed script.
  - Strict ownership enforcement: students can only read and verify their own issues.
- **Asset QR lookup**: Scan a QR code (camera via `html5-qrcode`) or choose an asset to pre-fill building, floor, room, and category.
- **Rule-based priority engine**: Automatically escalates safety keywords (e.g., `wire`, `spark`, `fire`, `gas`, `leak`, `exposed`) and `Safety` category to `CRITICAL`, with a plain-English reason stored on the issue.
- **Automatic team routing & SLA deadlines**: Maps categories to maintenance teams (`Electrical`, `Plumbing`, `HVAC`, `IT`, `Facilities`) and computes SLA target timestamps from the `sla_rules` table.
- **Duplicate detection**: Links new reports to an existing active issue for the same asset, or the same room + category reported within the last 24 hours.
- **Resolution proof & verification loop**: Technicians mark work resolved with an optional uploaded image (JPEG/PNG/WEBP, magic-byte checked, max 5 MB) or an `https://` proof link. Issues move to `AWAITING_VERIFICATION` until the reporting student confirms (`CLOSED`) or rejects with a reason (`REOPENED`).
- **Campus distribution map**: Shows building/floor/room active issue counts. Students see aggregate counts and only their own issue details.
- **Security hardening**: Startup `JWT_SECRET` strength check, `HS256` pinning, `helmet` security headers & CSP, restricted CORS (`ALLOWED_ORIGINS`), auth rate limiting, body size limits, magic-byte image validation, centralized input validation, and normalized error handling.

## Screenshots

> Add real screenshots after deploying or running locally.

- `docs/screenshots/home.png` — Landing page (placeholder)
- `docs/screenshots/student-dashboard.png` — Student portal and issue reporting modal (placeholder)
- `docs/screenshots/control-desk.png` — Maintenance dispatch queue and SLA filters (placeholder)
- `docs/screenshots/issue-detail.png` — Issue detail modal, proof cards, and audit timeline (placeholder)
- `docs/screenshots/campus-map.png` — Campus infrastructure distribution map (placeholder)

## Architecture

```mermaid
flowchart LR
  Browser["Browser SPA (HTML/CSS/JS)"] -->|"HTTPS / Bearer JWT"| Express["Express 5 API (server.js)"]
  Express --> Security["Helmet + CORS + Rate Limit"]
  Security --> Routes["Routes: auth, users, buildings, assets, issues, assignments, sla, notifications, analytics"]
  Routes --> Engines["Rule Engines: priorityEngine, assignmentEngine, duplicateDetector"]
  Routes --> Uploads["Multer + Magic-Byte Check (/uploads)"]
  Routes --> DB["DB Adapter (backend/config/db.js)"]
  DB --> PG["PostgreSQL 16+ (Production / CI)"]
  DB --> SQLite["SQLite (Local Dev Fallback)"]
```

## Database Design

Schema is defined in [`backend/database/schema.sql`](backend/database/schema.sql) with 13 normalized tables, foreign keys, unique constraints, and indexes:

```mermaid
erDiagram
  roles ||--o{ users : defines
  maintenance_teams ||--o{ users : groups
  buildings ||--o{ floors : contains
  floors ||--o{ rooms : contains
  rooms ||--o{ assets : houses
  users ||--o{ issues : reports
  assets ||--o{ issues : relates_to
  buildings ||--o{ issues : located_in
  floors ||--o{ issues : located_on
  rooms ||--o{ issues : located_at
  issues ||--o{ issues : duplicates
  issues ||--o| assignments : assigned_via
  maintenance_teams ||--o{ assignments : handles
  issues ||--o{ issue_images : stores
  issues ||--o{ issue_history : audits
  users ||--o{ notifications : receives
  issues ||--o{ notifications : triggers
  sla_rules {
    string category
    string severity
    number resolution_hours
    number warning_hours
  }
```

| Table | Purpose |
| --- | --- |
| `roles` | Reference table (`STUDENT`, `MAINTENANCE`, `ADMIN`). |
| `maintenance_teams` | Specialty teams used by auto-assignment. |
| `users` | Accounts with bcrypt password hashes and role checks. |
| `buildings`, `floors`, `rooms` | Campus location hierarchy with unique `(building_id, floor_number)` and `(floor_id, room_number)`. |
| `assets` | Tracked campus equipment with unique `asset_id` and `qr_code_data`. |
| `issues` | Core ticket table with priority explanation, SLA deadline, `resolved_at`, duplicate link, and reopen count. |
| `issue_images` | Optional image record table. |
| `assignments` | One active team/technician assignment per issue (`UNIQUE(issue_id)`). |
| `issue_history` | Append-only audit log of status changes and actors. |
| `notifications` | Per-user alerts with read status. |
| `sla_rules` | Configurable target and warning hours per `(category, severity)`. |

## Local Setup

### Requirements

- Node.js 22 LTS (Node 20+ supported)
- npm
- Optional: PostgreSQL 16+ or Docker

### 1. Install dependencies

```bash
npm install
```

### 2. Configure `.env`

Copy `.env.example` to `.env` and generate a strong `JWT_SECRET` (minimum 32 characters; startup fails if missing, short, or placeholder):

```bash
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Set `JWT_SECRET` in `.env`. To seed demo accounts locally, explicitly set:

```env
DEMO_MODE=true
DEMO_USER_PASSWORD=your-non-admin-demo-password
DEMO_ADMIN_PASSWORD=your-private-admin-password
```

Never use a public or hardcoded password for `DEMO_ADMIN_PASSWORD`.

### 3. Run the server

```bash
npm start
```

Open `http://localhost:3000`.

- With `DATABASE_URL` / `PGPASSWORD` left empty, local development uses SQLite at `backend/database/camfix.sqlite`.
- With `DATABASE_URL` or `PG*` configured (or `NODE_ENV=production` / `REQUIRE_POSTGRES=true`), PostgreSQL is used and required.

## Running Tests & Checks

```bash
npm run check   # JS syntax check across server, backend, and public/js
npm test        # Unit + integration tests (Node built-in test runner)
```

To run integration tests against a real PostgreSQL instance:

```bash
TEST_DATABASE_URL=postgres://camfix:password@127.0.0.1:5432/camfix_test npm test
```

GitHub Actions (`.github/workflows/ci.yml`) runs syntax checks, SQLite tests, PostgreSQL 16 service-container tests, and a Docker image build on every push and PR.

## Deployment Instructions

### Option A: Docker Compose (App + PostgreSQL)

1. Copy `.env.example` to `.env` and set strong values for `JWT_SECRET`, `PGPASSWORD`, and `ALLOWED_ORIGINS` (leave `DEMO_MODE=false` for real deployments).
2. Start services:

   ```bash
   docker compose up -d --build
   ```

3. Verify health:

   ```bash
   curl http://localhost:3000/api/health
   ```

4. Create your first real admin account via a one-off seed or database command using a private password (never commit credentials).

### Option B: Managed Node + PostgreSQL Host (e.g., Render, Railway, Fly.io)

1. Provision a managed PostgreSQL database and copy its `DATABASE_URL`.
2. Configure environment variables on the host:
   - `NODE_ENV=production`
   - `REQUIRE_POSTGRES=true`
   - `TRUST_PROXY=true` (when behind a reverse proxy/load balancer)
   - `JWT_SECRET=<random 64-hex string>`
   - `DATABASE_URL=<postgres connection string>`
   - `ALLOWED_ORIGINS=https://your-domain.example.com`
   - `DEMO_MODE=false`
3. Start command: `npm start`.
4. Health check path: `/api/health`.
5. Attach persistent storage for `/app/public/uploads` (or replace local disk uploads with object storage such as S3/GCS/Cloudinary before scaling to multiple instances).

## Known Limitations

- **Local disk uploads**: Uploaded images and generated QR PNGs are stored under `public/uploads/`. In multi-instance or ephemeral container environments, move uploads to object storage.
- **In-memory rate limiting**: `express-rate-limit` uses default memory storage, which resets on restart and is not shared across multiple Node processes. Use a Redis store for horizontal scaling.
- **Inline handlers in SPA**: The frontend currently uses inline `onclick` attributes and `style` attributes, so the Content Security Policy includes `'unsafe-inline'` for `script-src-attr` and `style-src`. Moving to `addEventListener` and external CSS classes would allow tightening CSP further.
- **Single-process JWT auth**: Tokens are stateless (`HS256`, 24h expiry by default). There is no server-side refresh token or revocation list yet.
- **Static SLA rules / no background cron**: SLA breach alerts are calculated dynamically on API requests rather than pushed by a background worker.
- **Browser camera QR scanning**: Requires HTTPS (or `localhost`) and user camera permission; manual Asset ID entry and asset list selection work as fallbacks.
- **Admin UI coverage**: Creating new `MAINTENANCE`/`ADMIN` users (`POST /api/users`) and manual reassignment (`POST /api/assignments`) are available via the API; the web UI focuses on asset/QR management, SLA rules viewing, and team roster viewing.
- **No automated end-to-end browser tests**: Automated tests cover unit logic and full API/RBAC/upload integration flows; Playwright/Cypress UI tests are not yet added.
