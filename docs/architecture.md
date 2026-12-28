# CAMFIX Architecture

## Repository Layout

```text
backend/
  src/
    app.js              # Express app factory (security, CORS, rate limit, routes, static files)
    server.js           # Startup entrypoint (dotenv, JWT_SECRET check, seed, listen)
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
    engines.test.js     # Unit tests (validation, auth secret, magic bytes, rule engines)
    api.test.js         # Integration tests (RBAC, ownership, lifecycle, uploads, rate limits)
frontend/
  index.html            # SPA shell and modals
  src/
    app.js              # Client router and bootstrap
    assets/             # styles.css and sample demo image
    utils/dom.js        # HTML escaping, safe href checks, toast alerts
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
  Auth --> Ctrl["Controllers (validation + ownership checks)"]
  Ctrl --> Svc["Services + Rule Engines"]
  Svc --> DB["db.js (PostgreSQL / SQLite)"]
  Ctrl --> Disk["backend/uploads (JPEG/PNG/WEBP, nosniff)"]
```

## Database Schema (13 Tables)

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
  issues ||--o{ issue_images : unused_optional
  issues ||--o{ issue_history : audits
  users ||--o{ notifications : receives
  issues ||--o{ notifications : triggers
```

- `issue_images` is retained in `schema.sql` for future multi-photo support; currently issues store `before_image_url` and `after_image_url` directly on `issues`.
- `floors` enforces `UNIQUE(building_id, floor_number)` and `rooms` enforces `UNIQUE(floor_id, room_number)`.
- `assignments` enforces `UNIQUE(issue_id)` (one active assignment record per issue).

## Rule Engines

1. **Priority Engine (`backend/src/utils/priorityEngine.js`)**: Scans descriptions for safety hazard keywords (`wire`, `spark`, `fire`, `smoke`, `electric shock`, `hazard`, `leak`, `flood`, `elevator`, `trap`, `blocked exit`, `emergency`, `gas`, `glass`, `collapse`, `exposed`, `short circuit`, `danger`). Any match, `Critical` severity, or `Safety` category escalates to `CRITICAL` with an explainable `priority_reason`.
2. **Assignment & SLA Engine (`backend/src/utils/assignmentEngine.js`)**: Maps categories to maintenance teams (exact match, then keyword fallback, then `Facilities Team`). Looks up `resolution_hours` from `sla_rules`, defaulting to `CRITICAL: 1h`, `HIGH: 4h`, `MEDIUM: 12h`, `LOW: 48h`.
3. **Duplicate Detector (`backend/src/utils/duplicateDetector.js`)**: Matches active non-`CLOSED`, non-duplicate issues on the same `asset_id`, or the same `room_id` + `category` within the last 24 hours. Timestamp comparison runs in JavaScript for PostgreSQL and SQLite parity.
