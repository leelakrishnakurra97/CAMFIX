# CAMFIX

Campus maintenance issue reporting, rule-based triage, dispatch tracking, and repair verification.

## Screenshots

No screenshots have been captured yet. Add them to `docs/screenshots/` after running the app locally (`home.png`, `student-dashboard.png`, `control-desk.png`, `issue-detail.png`, `campus-map.png`).

## Features

- Role-based access (`STUDENT`, `MAINTENANCE`, `ADMIN`). Public signup always creates `STUDENT`.
- Students can only read and verify their own issues; staff manage dispatch, status, and proof.
- **QR asset lookup**: Scan QR codes via browser camera (`html5-qrcode`) or select/type an Asset ID to pre-fill building, floor, room, and category. QR PNG labels are generated dynamically by `GET /api/assets/:assetId/qr.png` so they always work after a restart.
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

### Render Free + Neon Free (Public Demo)

A [`render.yaml`](render.yaml) blueprint is included for deploying Node.js on Render Free with PostgreSQL on Neon Free (verify current free-tier limits on the official Render and Neon pages during signup).

1. Create a Neon project and copy its PostgreSQL connection string (`DATABASE_URL`).
2. Create a Render Blueprint or Web Service connected to this repo (`buildCommand: npm ci`, `startCommand: npm start`, `healthCheckPath: /api/health`).
3. Set these private environment variables in Render (never commit or print them):
   - `JWT_SECRET` (generate 32+ random bytes with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
   - `DATABASE_URL` (your Neon connection string)
   - `ALLOWED_ORIGINS` (your exact Render URL, e.g. `https://<service-name>.onrender.com`)
   - `DEMO_USER_PASSWORD` (min 8 chars, for student/technician demo accounts)
   - `DEMO_ADMIN_PASSWORD` (min 8 chars, private, never share publicly)
4. `NODE_ENV=production`, `REQUIRE_POSTGRES=true`, `TRUST_PROXY=true`, and `DEMO_MODE=true` are pre-set in `render.yaml`.
5. Confirm `GET https://<your-app>/api/health` returns `{ "success": true, "status": "ok", "db": "postgresql" }`.

Note: Render Free uses a **temporary (ephemeral) filesystem**, so uploaded proof photos are cleared on restart, redeploy, or sleep. Missing proof images display a clear notice instead of a broken image icon, while QR PNGs are generated dynamically from the database and survive restarts.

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

- No live demo URL or captured screenshots yet (add them after deployment).
- On Render Free, uploaded proof images are **temporary** (ephemeral disk clears on restart/sleep); missing images show a clear message instead of a broken image. QR PNGs are generated dynamically from the database and survive restarts.
- Rate limiting uses in-memory storage (resets on restart, single process only).
- Inline `onclick` handlers in the SPA require `'unsafe-inline'` in CSP `script-src-attr`.
- Stateless JWTs (`HS256`, default 24h) with no refresh or revocation list.
- SLA breaches are computed on request rather than pushed by a background worker.
- `issue_images` exists in `schema.sql` for future multi-photo support but is currently unused.
- Creating staff/admin users (`POST /api/users`) and manual assignment (`POST /api/assignments`) are API-only.
- No browser E2E tests yet.
- `npm audit` reports 1 high-severity advisory in `tar@7.5.24` (affecting `tar <= 8.0.1`), pulled in transitively by `sqlite3@6.0.1` (`dependencies.tar: "^7.5.10"`) and `node-gyp`. No `7.x` patch exists; the fix is a major bump (`tar@8.0.2+`). Left unchanged without `--force` or `overrides` because `tar` is install/build-time tooling only and is not used at runtime or in PostgreSQL production.
