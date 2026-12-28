const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

// Configure isolated test environment before loading server modules
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'camfix-api-'));
process.env.JWT_SECRET = 'integration-test-secret-with-more-than-thirty-two-chars';
process.env.NODE_ENV = 'test';
process.env.ALLOWED_ORIGINS = 'https://allowed.example.com';
process.env.AUTH_RATE_LIMIT_MAX = '100';

// Allow running the exact same integration test suite against PostgreSQL when TEST_DATABASE_URL is provided
const useTestPostgres = Boolean(process.env.TEST_DATABASE_URL);
if (useTestPostgres) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.REQUIRE_POSTGRES = 'true';
  delete process.env.DB_CLIENT;
  delete process.env.SQLITE_PATH;
} else {
  process.env.DB_CLIENT = 'sqlite';
  process.env.SQLITE_PATH = path.join(tmpDir, 'api-test.sqlite');
}

const db = require('../backend/config/db');
const seed = require('../backend/database/seed');
const { createApp } = require('../server');

let server;
let baseUrl;

async function api(method, endpoint, { token, body, headers = {} } = {}) {
  const reqHeaders = { ...headers };
  if (token) reqHeaders.Authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined && !(body instanceof FormData)) {
    reqHeaders['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  } else {
    payload = body;
  }
  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers: reqHeaders,
    body: payload
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, headers: res.headers, body: json };
}

test.before(async () => {
  await db.closeDb();
  process.env.DEMO_MODE = 'false';
  await seed();

  // Verify no users were created when DEMO_MODE=false
  const userCount = await db.query('SELECT COUNT(*) as count FROM users');
  assert.equal(parseInt(userCount.rows[0].count, 10), 0, 'DEMO_MODE=false must not seed users');

  const app = createApp();
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  await db.closeDb();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('server fails at startup if JWT_SECRET is missing', () => {
  const env = { ...process.env, JWT_SECRET: '' };
  const result = spawnSync(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env,
    encoding: 'utf8',
    timeout: 5000
  });
  assert.notEqual(result.status, 0);
  assert.match(`${result.stderr}${result.stdout}`, /JWT_SECRET/);
});

test('health, config, security headers, and CORS restriction work', async () => {
  const health = await api('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.status, 'ok');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-powered-by'), null);

  const cfg = await api('GET', '/api/config');
  assert.equal(cfg.status, 200);
  assert.equal(cfg.body.demoMode, false);

  const allowedCors = await api('GET', '/api/health', {
    headers: { Origin: 'https://allowed.example.com' }
  });
  assert.equal(allowedCors.headers.get('access-control-allow-origin'), 'https://allowed.example.com');

  const blockedCors = await api('GET', '/api/health', {
    headers: { Origin: 'https://evil.example.com' }
  });
  assert.equal(blockedCors.headers.get('access-control-allow-origin'), null);
});

test('full auth, RBAC, ownership, lifecycle, SLA, duplicate, and upload security flow', async () => {
  // 1. Unauthenticated requests rejected
  assert.equal((await api('GET', '/api/issues')).status, 401);
  assert.equal((await api('GET', '/api/buildings')).status, 401);
  assert.equal((await api('GET', '/api/assets')).status, 401);
  assert.equal((await api('GET', '/api/assets/qr/AB2-305-P01')).status, 401);

  // 2. Public registration ALWAYS creates STUDENT (even when requesting ADMIN/MAINTENANCE)
  const s1Email = `s1-${Date.now()}@campus.edu`;
  const s1Reg = await api('POST', '/api/auth/register', {
    body: { name: 'Student One', email: s1Email, password: 'Password123!', role: 'ADMIN' }
  });
  assert.equal(s1Reg.status, 201);
  assert.equal(s1Reg.body.user.role, 'STUDENT');
  const s1Token = s1Reg.body.token;
  const s1Id = s1Reg.body.user.id;

  const s2Email = `s2-${Date.now()}@campus.edu`;
  const s2Reg = await api('POST', '/api/auth/register', {
    body: { name: 'Student Two', email: s2Email, password: 'Password123!', role: 'MAINTENANCE' }
  });
  assert.equal(s2Reg.status, 201);
  assert.equal(s2Reg.body.user.role, 'STUDENT');
  const s2Token = s2Reg.body.token;

  // Duplicate email & weak password rejected
  assert.equal((await api('POST', '/api/auth/register', {
    body: { name: 'Dup', email: s1Email, password: 'Password123!' }
  })).status, 409);
  assert.equal((await api('POST', '/api/auth/register', {
    body: { name: 'Weak', email: `weak-${Date.now()}@campus.edu`, password: '123' }
  })).status, 400);

  // Bootstrap an ADMIN account directly via DB (as only seed/admin can create non-STUDENT roles)
  const bcrypt = require('bcryptjs');
  const adminEmail = `admin-${Date.now()}@campus.edu`;
  const adminPass = 'AdminStr0ng!Pass';
  const adminHash = await bcrypt.hash(adminPass, 10);
  await db.query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4)`,
    ['Test Admin', adminEmail, adminHash, 'ADMIN']
  );
  const adminLogin = await api('POST', '/api/auth/login', {
    body: { email: adminEmail, password: adminPass }
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.body.token;

  // Wrong password rejected
  assert.equal((await api('POST', '/api/auth/login', {
    body: { email: adminEmail, password: 'WrongPassword!' }
  })).status, 401);

  // ADMIN creates MAINTENANCE user via admin-only endpoint
  const techEmail = `tech-${Date.now()}@campus.edu`;
  const techCreate = await api('POST', '/api/users', {
    token: adminToken,
    body: { name: 'Test Tech', email: techEmail, password: 'TechPassword123!', role: 'MAINTENANCE' }
  });
  assert.equal(techCreate.status, 201);
  assert.equal(techCreate.body.user.role, 'MAINTENANCE');
  const techLogin = await api('POST', '/api/auth/login', {
    body: { email: techEmail, password: 'TechPassword123!' }
  });
  const techToken = techLogin.body.token;

  // Student denied from admin/staff endpoints
  assert.equal((await api('GET', '/api/users', { token: s1Token })).status, 403);
  assert.equal((await api('POST', '/api/users', {
    token: s1Token,
    body: { name: 'X', email: 'x@campus.edu', password: 'Password123!', role: 'ADMIN' }
  })).status, 403);
  assert.equal((await api('GET', '/api/assignments', { token: s1Token })).status, 403);
  assert.equal((await api('GET', '/api/sla/breaches', { token: s1Token })).status, 403);
  assert.equal((await api('POST', '/api/sla/rules', {
    token: s1Token,
    body: { category: 'HVAC', severity: 'Low', resolution_hours: 10 }
  })).status, 403);
  assert.equal((await api('GET', '/api/analytics/dashboard', { token: s1Token })).status, 403);

  // Maintenance allowed on staff reads, denied on admin writes
  assert.equal((await api('GET', '/api/assignments', { token: techToken })).status, 200);
  assert.equal((await api('GET', '/api/sla/breaches', { token: techToken })).status, 200);
  assert.equal((await api('POST', '/api/users', {
    token: techToken,
    body: { name: 'Nope', email: 'nope@campus.edu', password: 'Password123!', role: 'ADMIN' }
  })).status, 403);
  assert.equal((await api('PUT', `/api/users/${s1Id}/team`, {
    token: techToken,
    body: { team_id: 1 }
  })).status, 403);

  // 3. Maintenance cannot see student personal emails in GET /api/users
  const techUsers = await api('GET', '/api/users', { token: techToken });
  assert.equal(techUsers.status, 200);
  assert.ok(techUsers.body.users.every((u) => u.email === undefined));

  // 4. Student 1 submits a CRITICAL issue (triggers auto-priority + auto-assign)
  const bldgs = await api('GET', '/api/buildings', { token: s1Token });
  const ab2 = bldgs.body.buildings.find((b) => b.code === 'AB-2');
  const fl3 = ab2.floors.find((f) => f.floor_number === 3);

  const createIssue = await api('POST', '/api/issues', {
    token: s1Token,
    body: {
      building_id: ab2.id,
      floor_id: fl3.id,
      room_id: '306',
      category: 'Electrical',
      severity: 'Medium',
      description: 'Exposed wire sparking near workstation outlet'
    }
  });
  assert.equal(createIssue.status, 201);
  assert.equal(createIssue.body.issue.priority, 'CRITICAL');
  assert.equal(createIssue.body.issue.status, 'ASSIGNED');
  assert.ok(createIssue.body.issue.sla_deadline);
  const issueId = createIssue.body.issue.id;
  const issueCode = createIssue.body.issue.issue_code;

  // Duplicate report in same room + category within 24h flagged
  const dupIssue = await api('POST', '/api/issues', {
    token: s2Token,
    body: {
      building_id: ab2.id,
      floor_id: fl3.id,
      room_id: '306',
      category: 'Electrical',
      severity: 'High',
      description: 'Same power socket sparking loudly'
    }
  });
  assert.equal(dupIssue.status, 201);
  assert.equal(dupIssue.body.duplicateCheck.isDuplicate, true);
  assert.equal(dupIssue.body.issue.parent_issue_id, issueId);

  // 5. Ownership checks: Student 2 cannot read or modify Student 1's issue
  const s2ListSpoof = await api('GET', `/api/issues?student_id=${s1Id}`, { token: s2Token });
  assert.equal(s2ListSpoof.status, 200);
  assert.ok(s2ListSpoof.body.issues.every((i) => i.id !== issueId));
  assert.equal((await api('GET', `/api/issues/${issueId}`, { token: s2Token })).status, 403);
  assert.equal((await api('PATCH', `/api/issues/${issueId}/status`, {
    token: s2Token,
    body: { status: 'CLOSED' }
  })).status, 403);

  // Campus map hides other students' issue codes from Student 2
  const s2Map = await api('GET', '/api/analytics/campus-map', { token: s2Token });
  assert.equal(s2Map.status, 200);
  const s2MapJson = JSON.stringify(s2Map.body);
  assert.ok(!s2MapJson.includes(issueCode), 'Student 2 must not see Student 1 issue code on campus map');

  // 6. Reject spoofed file upload (SVG pretending to be PNG)
  const spoofForm = new FormData();
  spoofForm.append('building_id', String(ab2.id));
  spoofForm.append('floor_id', String(fl3.id));
  spoofForm.append('room_id', '305');
  spoofForm.append('category', 'Furniture');
  spoofForm.append('severity', 'Low');
  spoofForm.append('description', 'Spoofed upload security test case');
  spoofForm.append('image', new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/png' }), 'evil.png');
  const spoofRes = await api('POST', '/api/issues', { token: s1Token, body: spoofForm });
  assert.equal(spoofRes.status, 400);

  // 7. Reject javascript: resolution URL
  const badUrl = await api('PATCH', `/api/issues/${issueId}/status`, {
    token: techToken,
    body: { status: 'RESOLVED', resolution_url: 'javascript:alert(1)' }
  });
  assert.equal(badUrl.status, 400);

  // 8. Student cannot verify before AWAITING_VERIFICATION (409)
  assert.equal((await api('POST', `/api/issues/${issueId}/verify`, {
    token: s1Token,
    body: { confirmed: true }
  })).status, 409);

  // 9. Maintenance resolves with valid https:// URL -> AWAITING_VERIFICATION
  const resolveRes = await api('PATCH', `/api/issues/${issueId}/status`, {
    token: techToken,
    body: {
      status: 'RESOLVED',
      notes: 'Replaced burnt socket and tested.',
      resolution_url: 'https://drive.google.com/file/d/test123/view'
    }
  });
  assert.equal(resolveRes.status, 200);
  assert.equal(resolveRes.body.status, 'AWAITING_VERIFICATION');

  // Student 1 rejects -> REOPENED
  const reopenRes = await api('POST', `/api/issues/${issueId}/verify`, {
    token: s1Token,
    body: { confirmed: false, reopen_reason: 'Outlet still trips breaker.' }
  });
  assert.equal(reopenRes.status, 200);
  assert.equal(reopenRes.body.status, 'REOPENED');

  // Maintenance re-resolves -> Student confirms -> CLOSED
  assert.equal((await api('PATCH', `/api/issues/${issueId}/status`, {
    token: techToken,
    body: { status: 'RESOLVED', notes: 'Replaced breaker.' }
  })).status, 200);
  const closeRes = await api('POST', `/api/issues/${issueId}/verify`, {
    token: s1Token,
    body: { confirmed: true }
  });
  assert.equal(closeRes.status, 200);
  assert.equal(closeRes.body.status, 'CLOSED');

  // 10. Analytics dashboard returns real computed metrics (not hardcoded '3.4')
  const dash = await api('GET', '/api/analytics/dashboard', { token: adminToken });
  assert.equal(dash.status, 200);
  assert.equal(dash.body.kpis.closed, 1);
  assert.equal(typeof dash.body.kpis.avgResolutionHours, 'number');
  assert.notEqual(dash.body.kpis.avgResolutionHours, '3.4');

  // 11. Admin SLA rule validation & update
  const slaRes = await api('POST', '/api/sla/rules', {
    token: adminToken,
    body: { category: 'HVAC', severity: 'Low', resolution_hours: 24, warning_hours: 6 }
  });
  assert.equal(slaRes.status, 200);
  assert.equal((await api('POST', '/api/sla/rules', {
    token: adminToken,
    body: { category: 'HVAC', severity: 'Low', resolution_hours: 10, warning_hours: 12 }
  })).status, 400);
});

test('demo seed requires DEMO_ADMIN_PASSWORD for admin account', async () => {
  const demoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'camfix-demo-'));
  try {
    const res = spawnSync(
      process.execPath,
      ['-e', `
        process.env.DB_CLIENT = 'sqlite';
        process.env.SQLITE_PATH = ${JSON.stringify(path.join(demoDir, 'demo.sqlite'))};
        process.env.DEMO_MODE = 'true';
        process.env.DEMO_USER_PASSWORD = 'DemoUserPass123!';
        delete process.env.DEMO_ADMIN_PASSWORD;
        const seed = require('./backend/database/seed');
        const db = require('./backend/config/db');
        seed().then(async () => {
          const admins = await db.query("SELECT email FROM users WHERE role = 'ADMIN'");
          const students = await db.query("SELECT email FROM users WHERE role = 'STUDENT'");
          const assets = await db.query("SELECT asset_id FROM assets WHERE asset_id = 'HOSTEL-A10-W01'");
          console.log(JSON.stringify({ admins: admins.rows.length, students: students.rows.length, hostelAsset: assets.rows.length }));
          await db.closeDb();
        }).catch((e) => { console.error(e); process.exit(1); });
      `],
      { cwd: path.join(__dirname, '..'), encoding: 'utf8' }
    );
    assert.equal(res.status, 0, res.stderr);
    const lines = res.stdout.trim().split(/\r?\n/);
    const summary = JSON.parse(lines[lines.length - 1]);
    assert.equal(summary.admins, 0, 'Demo admin must NOT be seeded without DEMO_ADMIN_PASSWORD');
    assert.equal(summary.students, 2);
    assert.equal(summary.hostelAsset, 1, 'HOSTEL-A10-W01 asset must exist');
  } finally {
    fs.rmSync(demoDir, { recursive: true, force: true });
  }
});

test('auth rate limiter returns 429 after exceeding max attempts', async () => {
  process.env.AUTH_RATE_LIMIT_MAX = '2';
  const limitedApp = createApp();
  const limitedServer = limitedApp.listen(0);
  await new Promise((resolve) => limitedServer.once('listening', resolve));
  const url = `http://127.0.0.1:${limitedServer.address().port}/api/auth/login`;
  try {
    const r1 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: 'x' }) });
    const r2 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: 'x' }) });
    const r3 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'a@b.co', password: 'x' }) });
    assert.equal(r1.status, 401);
    assert.equal(r2.status, 401);
    assert.equal(r3.status, 429);
  } finally {
    process.env.AUTH_RATE_LIMIT_MAX = '100';
    await new Promise((resolve) => limitedServer.close(resolve));
  }
});
