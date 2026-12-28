# CAMFIX Architecture

## Repository Layout

```text
backend/
  src/
    app.js              # Express app factory (security, CORS, rate limit, routes, static files)
    server.js           # Entrypoint (dotenv, JWT_SECRET check, seed, listen)
    config/db.js        # PostgreSQL + SQLite adapter
    middleware/         # auth, errorHandler, upload (magic-byte check), validate
    routes/             # Express route definitions
    controllers/        # HTTP request/response handlers
    services/           # issueService, analyticsService, qrService
    utils/              # priorityEngine, assignmentEngine, duplicateDetector
  database/
    schema.sql          # 13 normalized tables, constraints, and indexes
    seed.js             # Idempotent reference seed + DEMO_MODE-gated sample data
  tests/
    engines.test.js     # Unit tests
    api.test.js         # Integration tests (RBAC, ownership, lifecycle, uploads, rate limits)
frontend/
  index.html            # SPA shell and modals
  src/
    app.js              # Client router and bootstrap
    assets/             # styles.css and demo sample image
    utils/dom.js        # HTML escaping, safe URL checks, toast helper
    services/           # api.js (fetch wrapper), auth.js (session + forms)
    hooks/              # modal.js (focus/Escape handling), notifications.js (polling)
    components/         # qrScanner.js, campusMap.js, issueDetail.js
    pages/              # home.js, studentDashboard.js, maintenanceDashboard.js, adminDashboard.js
docs/
  screenshots/          # Screenshot placeholders
  architecture.md       # This document
  api.md                # REST API reference
```

## Request Lifecycle

```mermaid
flowchart LR
  Client["Browser SPA (frontend/)"] -->|"Bearer JWT"| Express["Express 5 (backend/src/app.js)"]
  Express --> MW["Helmet + CORS + Rate Limit + JSON 1MB Limit"]
  MW --> Auth["verifyToken + requireRole"]
  Auth --> Ctrl["Controllers (validation + ownership)"]
  Ctrl --> Svc["Services & Rule Engines"]
  Svc --> DB["db.js (PostgreSQL / SQLite)"]
  Ctrl --> Disk["backend/uploads (JPEG/PNG/WEBP, nosniff)"]
```

## Database Schema

13 tables defined in `backend/database/schema.sql`:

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
  issues ||--o{ issue_images : optional_unused
  issues ||--o{ issue_history : audits
  users ||--o{ notifications : receives
  issues ||--o{ notifications : triggers
```

- `issue_images` is retained for future multi-photo support; currently `before_image_url` and `after_image_url` live on `issues`.
- `floors` enforces `UNIQUE(building_id, floor_number)`, `rooms` enforces `UNIQUE(floor_id, room_number)`, and `assignments` enforces `UNIQUE(issue_id)`.

## Key Design Decisions and Trade-offs

- **Express 5 + vanilla JS SPA:** Avoids bundler overhead and keeps the project small. Trade-off: inline `onclick` handlers require `'unsafe-inline'` in CSP `script-src-attr`.
- **PostgreSQL with SQLite fallback (`backend/src/config/db.js`):** Production, Docker, and CI run PostgreSQL (`REQUIRE_POSTGRES=true` disables silent fallback in production). Local dev falls back to SQLite for zero-config setup. Placeholder and keyword rewriting runs only outside single-quoted string literals; `RETURNING` uses `sqliteDb.all()`; `LOWER(col) LIKE` replaces `ILIKE`; and 24-hour duplicate windows and analytics metrics are computed in JS for parity.
- **Fail-fast JWT config and strict RBAC:** `JWT_SECRET` must be set, at least 32 characters, and not a known placeholder value. Tokens are pinned to `HS256`. Public registration ignores any client `role` and always inserts `STUDENT`. Students can only read and verify their own issues and only see aggregate counts plus their own issues on the campus map.
- **Magic-byte upload validation:** Multer restricts MIME types to JPEG/PNG/WEBP (max 5 MB default) and renames files with `crypto.randomUUID()`. `verifyUploadedImage` verifies the file signature bytes and deletes mismatches before returning `400`. Uploads are served with `X-Content-Type-Options: nosniff`.
- **Safe proof URLs:** Both backend (`validateSafeUrl`) and frontend (`dom.isSafeHref`) permit only `https://` URLs or `/uploads/<safe-file>` paths to block `javascript:` URIs.
- **Race-safe issue codes:** `generateIssueCode` uses `COALESCE(MAX(id), 0) + 1001` inside a 5-attempt retry loop catching unique constraint errors (appending random hex on late retries). A PostgreSQL `SEQUENCE` would replace retries at higher write volume.
- **Demo seeding safety:** Reference data (roles, teams, buildings, floors, rooms, SLA rules) seeds idempotently. Demo users and sample issues seed only when `DEMO_MODE=true`. The demo `ADMIN` account requires a private `DEMO_ADMIN_PASSWORD` and is never given a hardcoded password.

## Rule Engines

1. **Priority Engine (`backend/src/utils/priorityEngine.js`):** Checks descriptions for safety hazard keywords (`wire`, `spark`, `fire`, `smoke`, `electric shock`, `hazard`, `leak`, `flood`, `elevator`, `trap`, `blocked exit`, `emergency`, `gas`, `glass`, `collapse`, `exposed`, `short circuit`, `danger`). Any match, `Critical` severity, or `Safety` category escalates to `CRITICAL` and records why in `priority_reason`. Otherwise severity maps to `HIGH`, `MEDIUM`, or `LOW`.
2. **Assignment & SLA Engine (`backend/src/utils/assignmentEngine.js`):** Matches category to a team specialty, falling back to keyword groups (`electric`/`light`, `plumb`/`water`/`washroom`, `hvac`/`ac`/`fan`, `projector`/`it`/`network`/`av`) and then `Facilities Team`. Deadlines come from `sla_rules` with fallback hours (`CRITICAL: 1h`, `HIGH: 4h`, `MEDIUM: 12h`, `LOW: 48h`). SLA status (`BREACHED`, `APPROACHING DEADLINE`, `ON TRACK`) is calculated on read.
3. **Duplicate Detector (`backend/src/utils/duplicateDetector.js`):** Checks for an active non-`CLOSED`, non-duplicate issue on the same `asset_id`, or in the same `room_id` and `category` created within the last 24 hours. Matches are still stored with `is_duplicate = true` and `parent_issue_id`, and skipped for auto-assignment.

## Scaling Considerations

To run multiple instances horizontally: replace local disk uploads (`backend/uploads/`) with object storage (S3/GCS), back `express-rate-limit` with Redis, switch issue codes to a PostgreSQL `SEQUENCE`, and add a background worker for proactive SLA alerts.
