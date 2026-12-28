# CAMFIX

Campus maintenance issue reporting, rule-based triage, dispatch tracking, and repair verification.

## Screenshots

No screenshots have been captured yet. Add them to `docs/screenshots/` after running the app locally (`home.png`, `student-dashboard.png`, `control-desk.png`, `issue-detail.png`, `campus-map.png`).

## Features

- Role-based access (`STUDENT`, `MAINTENANCE`, `ADMIN`). Public signup always creates `STUDENT`.
- Students can only read and verify their own issues; staff manage dispatch, status, and proof.
- QR asset lookup (camera via `html5-qrcode` or manual ID) to pre-fill building, floor, room, and category.
- Rule-based priority escalation for safety hazards with stored `priority_reason`.
- Auto-assignment to maintenance teams, SLA deadlines from `sla_rules`, and 24-hour duplicate detection.
- Repair proof upload (JPEG/PNG/WEBP, magic-byte checked, max 5 MB) or `https://` link before student confirmation (`CLOSED`) or reopening (`REOPENED`).
- Security defaults: required 32+ char `JWT_SECRET` (`HS256`), `helmet` headers/CSP, restricted CORS, rate limiting, `1mb` body limit, and `DEMO_MODE`-gated demo accounts with no public admin password.

## Stack

- Node.js 22 (20+ supported), Express 5, `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `multer`, `qrcode`, `dotenv`
- PostgreSQL 16+ (production, Docker, CI) with SQLite fallback for local development
- Vanilla HTML, CSS, JavaScript SPA (`html5-qrcode`)
- `node --test`, ESLint, Prettier, Docker / Docker Compose, GitHub Actions

## Setup

### Local

```bash
npm install
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Put the generated value in `.env` as `JWT_SECRET`, then run:

```bash
npm start
```

Open `http://localhost:3000`. Leave `DATABASE_URL` and `PGPASSWORD` empty for local SQLite, or set PostgreSQL credentials. To seed demo accounts locally, set `DEMO_MODE=true`, `DEMO_USER_PASSWORD`, and a private `DEMO_ADMIN_PASSWORD` (do not enter real information in demo mode).

### Docker Compose

Set `JWT_SECRET`, `PGPASSWORD`, and `ALLOWED_ORIGINS` in `.env` (keep `DEMO_MODE=false` for real deployments), then run:

```bash
docker compose up -d --build
curl http://localhost:3000/api/health
```

## Tests & Checks

```bash
npm run check         # Syntax check across backend and frontend JS
npm run lint          # ESLint
npm run format:check  # Prettier
npm test              # Unit and integration tests (SQLite by default)
```

To run integration tests against PostgreSQL:

```bash
TEST_DATABASE_URL=postgres://camfix:password@127.0.0.1:5432/camfix_test npm test
```

See [`docs/architecture.md`](docs/architecture.md) for architecture diagrams, design decisions, and rule logic, and [`docs/api.md`](docs/api.md) for endpoints.

## Limitations

- No deployed live URL or captured screenshots yet.
- Uploads and QR PNGs are stored on local disk (`backend/uploads/`), not object storage.
- Rate limiting uses in-memory storage (resets on restart, single process only).
- Inline `onclick` handlers in the SPA require `'unsafe-inline'` in CSP `script-src-attr`.
- Stateless JWTs (`HS256`, default 24h) with no refresh or revocation list.
- SLA breaches are computed on request rather than pushed by a background worker.
- `issue_images` exists in `schema.sql` for future multi-photo support but is currently unused.
- Creating staff/admin users (`POST /api/users`) and manual assignment (`POST /api/assignments`) are API-only.
- No browser E2E tests yet; `npm audit` reports 1 high transitive vulnerability in `tar` (via `sqlite3` build tooling).
