# CAMFIX - Interview Guide

This document explains the key design decisions, trade-offs, and rule-based logic in CAMFIX in plain English, along with likely interview questions and concise answers.

## 1. Key Architectural Decisions & Trade-offs

### Express 5 + Vanilla JS SPA (no React/Vue build step)
- **Why:** Keeps the codebase small, fast to run, and easy to inspect without bundler overhead.
- **Trade-off:** Less component structure than React/TypeScript, and inline event handlers (`onclick`) weaken CSP slightly because `'unsafe-inline'` is needed for `script-src-attr`.

### Dual-database adapter (`backend/src/config/db.js`: PostgreSQL + SQLite)
- **Why:** PostgreSQL is used in production, Docker, and CI; SQLite lets developers run and test the app locally with zero database setup.
- **Trade-off:** Maintaining SQL portability across two engines requires discipline. We solved known differences explicitly:
  - Converting `$1, $2` placeholders and `NOW()`/`BOOLEAN` tokens **only outside single-quoted strings**.
  - Handling `RETURNING *` in SQLite via `db.all()` so inserts return full rows like PostgreSQL.
  - Using `LOWER(col) LIKE ...` instead of Postgres-only `ILIKE`.
  - Doing the 24-hour duplicate window comparison and analytics aggregations (`avgResolutionHours`, SLA breach checks) in JavaScript so timestamps behave identically on both engines.
  - Enforcing `REQUIRE_POSTGRES=true` in production so a broken prod database never silently falls back to SQLite.

### Fail-fast JWT configuration & strict RBAC
- **Why:** Early security review found public signup could request `ADMIN` or `MAINTENANCE`, and students could read/modify other students' issues.
- **How it works now:**
  - `JWT_SECRET` must be present, at least 32 characters, and not a known placeholder value; otherwise the process exits before listening.
  - Tokens are signed and verified explicitly with `HS256`.
  - Public `POST /api/auth/register` ignores any client `role` field and always inserts `STUDENT`. Only an authenticated `ADMIN` (`POST /api/users`) or the seed script can create staff/admin accounts.
  - Every route enforces role and ownership: students only see their own issues (even if they spoof `?student_id=`), can only verify issues they own that are in `AWAITING_VERIFICATION`, and only see aggregate counts + their own issues on the campus map.

### Magic-byte file upload validation
- **Why:** Checking only `file.mimetype` or the original filename lets attackers upload SVG or HTML files disguised as images (stored XSS).
- **How it works:** Multer allows only `image/jpeg`, `image/png`, and `image/webp` up to 5 MB, renames files with `crypto.randomUUID()`, and then `verifyUploadedImage` reads the first 12 bytes of the saved file to confirm the real JPEG (`FF D8 FF`), PNG (`89 50 4E 47 0D 0A 1A 0A`), or WEBP (`RIFF...WEBP`) signature. Invalid files are deleted immediately and rejected with `400`. Uploaded files are served with `X-Content-Type-Options: nosniff`.

### Demo safety
- **Why:** Default hardcoded passwords (especially for `ADMIN`) are a common portfolio vulnerability.
- **How it works:** Base reference data (roles, teams, buildings, floors, rooms, SLA rules) is seeded idempotently. Demo users and sample issues only seed when `DEMO_MODE=true`. The demo `ADMIN` account is never seeded without a private `DEMO_ADMIN_PASSWORD`, and passwords are never printed to logs.

## 2. How the Rule-Based Logic Works (Simple English)

CAMFIX intentionally uses deterministic, explainable rules instead of an opaque ML model so campus staff can see **why** a ticket got its priority, team, and deadline.

### Priority Engine (`backend/src/utils/priorityEngine.js`)
1. Scan the description for safety hazard keywords (`wire`, `spark`, `fire`, `smoke`, `electric shock`, `hazard`, `leak`, `flood`, `elevator`, `trap`, `blocked exit`, `emergency`, `gas`, `glass`, `collapse`, `exposed`, `short circuit`, `danger`).
2. If any keyword matches, or severity is `Critical`, or category is `Safety`, assign **`CRITICAL`** and record the matched keyword(s) in `priority_reason`.
3. Otherwise map `High` -> `HIGH`, `Medium` -> `MEDIUM`, and `Low` -> `LOW` with a clear reason noting the category impact.

### Auto-Assignment & SLA Engine (`backend/src/utils/assignmentEngine.js`)
1. Look for a maintenance team whose specialty exactly matches the issue category.
2. If no exact match exists, fall back to keyword groups (`electric`/`light` -> Electrical, `plumb`/`water`/`washroom` -> Plumbing, `hvac`/`ac`/`fan` -> HVAC, `projector`/`it`/`network`/`av` -> IT, everything else -> Facilities).
3. Look up `(category, severity)` in `sla_rules` to get `resolution_hours`. If no rule exists, use defaults: `CRITICAL` 1h, `HIGH` 4h, `MEDIUM` 12h, `LOW` 48h.
4. Save `sla_deadline = now + resolution_hours`. When issues are fetched, SLA status is computed dynamically: `BREACHED` (past deadline), `APPROACHING DEADLINE` (under 2 hours left), or `ON TRACK`.

### Duplicate Detector (`backend/src/utils/duplicateDetector.js`)
1. If an `asset_id` is attached, check for any non-`CLOSED`, non-duplicate issue on that same asset.
2. Otherwise, check for any non-`CLOSED`, non-duplicate issue in the same `room_id` and `category` created within the last **24 hours**.
3. If a match is found, the new report is still saved (so the reporter gets tracking and confirmation), marked `is_duplicate = true`, linked via `parent_issue_id`, and kept out of duplicate auto-assignment.

## 3. Likely Interview Questions & Answers

**Q: Why not use AI/ML to classify priorities?**
> With a small campus dataset, safety-critical faults cannot afford black-box misses or training lag. Keyword + severity rules are fast, deterministic, zero-cost, and explainable (`priority_reason` tells staff exactly why a ticket was escalated). Once enough real historical tickets exist, ML could assist with duplicate text similarity or SLA forecasting while keeping safety rules as a hard override.

**Q: What was the biggest security bug you found in this codebase?**
> Public registration trusted the `role` field in the request body, so any visitor could register directly as `ADMIN`. In addition, `PATCH /api/issues/:id/status` had no role check and `GET /api/issues/:id` had no ownership check, so students could read and close anyone's tickets. Fixing those plus removing hardcoded demo admin passwords and validating uploaded file magic bytes closed the highest-risk vulnerabilities.

**Q: How do you prevent race conditions when generating issue codes like `#1001`?**
> Previously it used `SELECT COUNT(*) + 1001`, which collides after deletes or concurrent requests. Now it uses `COALESCE(MAX(id), 0) + 1001` inside a retry loop (up to 5 attempts) that catches unique constraint errors (`23505` / `UNIQUE constraint failed`) and appends a random hex suffix on later retries. At larger scale, a PostgreSQL `SEQUENCE` would eliminate retries completely.

**Q: Why did `resolution_url` need validation if the frontend escapes HTML?**
> HTML escaping prevents `<script>` injection in text, but putting an untrusted string inside an `<a href="...">` still allows `javascript:alert(1)`. Both the backend (`validateSafeUrl`) and frontend (`app.isSafeHref`) allow only `https://` URLs or `/uploads/<safe-filename>` paths.

**Q: How would you scale CAMFIX to multiple servers?**
> Replace local disk uploads with object storage (S3/GCS) using signed URLs, back `express-rate-limit` with Redis, use a PostgreSQL `SEQUENCE` for issue codes, add a background worker for proactive SLA warning notifications, and split out refresh/revoked token handling if immediate session invalidation is required.

**Q: What is currently unverified or still missing?**
> The app's automated tests run against SQLite locally and are configured to run against PostgreSQL 16 in GitHub Actions via `TEST_DATABASE_URL`. Horizontal scaling pieces (S3 uploads, Redis rate-limit store), Playwright E2E browser tests, and full removal of inline HTML handlers for a stricter CSP are noted as known limitations in `README.md`.
