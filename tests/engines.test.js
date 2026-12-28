const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

// Set safe secret before importing auth middleware
process.env.JWT_SECRET = 'test-secret-key-with-more-than-thirty-two-chars-12345';

const { validateJwtSecret } = require('../backend/middleware/auth');
const {
  validateEmail,
  validatePassword,
  validateText,
  validateEnum,
  validateSafeUrl,
  parsePositiveInt,
  validateAssetCode,
  ALLOWED_CATEGORIES
} = require('../backend/middleware/validate');
const { hasValidMagicBytes } = require('../backend/middleware/upload');
const { calculatePriority } = require('../backend/utils/priorityEngine');
const db = require('../backend/config/db');
const { ensureSchemaMigrations, seedReferenceData } = require('../backend/database/seed');
const { autoAssignTeam, calculateSlaDeadline } = require('../backend/utils/assignmentEngine');
const { checkForDuplicates } = require('../backend/utils/duplicateDetector');

test('validateJwtSecret rejects missing, short, and placeholder secrets', () => {
  assert.throws(() => validateJwtSecret(''), /JWT_SECRET must be set/);
  assert.throws(() => validateJwtSecret('too-short'), /at least 32 characters/);
  assert.throws(() => validateJwtSecret('replace-with-a-unique-random-secret'), /placeholder/);
  assert.equal(
    validateJwtSecret('a-valid-unique-random-secret-key-of-sufficient-length'),
    'a-valid-unique-random-secret-key-of-sufficient-length'
  );
});

test('validate helpers enforce email, password, IDs, enums, asset IDs, and safe URLs', () => {
  assert.equal(validateEmail('  User@Campus.EDU '), 'user@campus.edu');
  assert.throws(() => validateEmail('not-an-email'));

  assert.equal(validatePassword('StrongPass1!'), 'StrongPass1!');
  assert.throws(() => validatePassword('short'));

  assert.equal(parsePositiveInt('42', 'id'), 42);
  assert.throws(() => parsePositiveInt('0', 'id'));
  assert.throws(() => parsePositiveInt('-5', 'id'));
  assert.throws(() => parsePositiveInt('12abc', 'id'));

  assert.equal(validateEnum('electrical', ALLOWED_CATEGORIES, 'category', { caseInsensitive: true }), 'Electrical');
  assert.throws(() => validateEnum('InvalidCat', ALLOWED_CATEGORIES, 'category'));

  assert.equal(validateAssetCode('AB2-305-P01'), 'AB2-305-P01');
  assert.throws(() => validateAssetCode('../etc/passwd'));

  assert.equal(validateSafeUrl('https://drive.google.com/file/d/abc123/view'), 'https://drive.google.com/file/d/abc123/view');
  assert.equal(validateSafeUrl('/uploads/img-123.png'), '/uploads/img-123.png');
  assert.throws(() => validateSafeUrl('javascript:alert(1)'));
  assert.throws(() => validateSafeUrl('http://insecure.example.com/file.png'));
  assert.throws(() => validateSafeUrl('data:text/html,<script>alert(1)</script>'));

  assert.equal(validateText('  hello  ', { fieldName: 'note' }), 'hello');
  assert.throws(() => validateText('   ', { fieldName: 'note', required: true }));
});

test('hasValidMagicBytes accepts valid JPEG/PNG/WEBP and rejects spoofed files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'camfix-magic-'));
  try {
    const jpg = path.join(tmpDir, 'test.jpg');
    fs.writeFileSync(jpg, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));
    assert.equal(hasValidMagicBytes(jpg, 'image/jpeg'), true);
    assert.equal(hasValidMagicBytes(jpg, 'image/png'), false);

    const png = path.join(tmpDir, 'test.png');
    fs.writeFileSync(png, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]));
    assert.equal(hasValidMagicBytes(png, 'image/png'), true);

    const webp = path.join(tmpDir, 'test.webp');
    fs.writeFileSync(webp, Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'binary'));
    assert.equal(hasValidMagicBytes(webp, 'image/webp'), true);

    const spoof = path.join(tmpDir, 'spoof.png');
    fs.writeFileSync(spoof, '<svg onload="alert(1)"></svg>');
    assert.equal(hasValidMagicBytes(spoof, 'image/png'), false);
    assert.equal(hasValidMagicBytes(spoof, 'image/jpeg'), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('priorityEngine classifies hazards, high, medium, and low severities', () => {
  const crit = calculatePriority('Electrical', 'Low', 'Exposed live wire causing sparks');
  assert.equal(crit.priority, 'CRITICAL');
  assert.match(crit.reason, /wire/i);

  const safetyCat = calculatePriority('Safety', 'Low', 'Slippery staircase');
  assert.equal(safetyCat.priority, 'CRITICAL');

  const high = calculatePriority('HVAC', 'High', 'Air conditioning unit stopped cooling');
  assert.equal(high.priority, 'HIGH');

  const med = calculatePriority('IT/Network', 'Medium', 'Slow classroom Wi-Fi connection');
  assert.equal(med.priority, 'MEDIUM');

  const low = calculatePriority('Furniture', 'Low', 'Loose chair armrest');
  assert.equal(low.priority, 'LOW');
});

test('assignmentEngine, SLA calculator, and duplicateDetector work on database', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'camfix-eng-'));
  process.env.DB_CLIENT = 'sqlite';
  process.env.SQLITE_PATH = path.join(tmpDir, 'test.sqlite');

  try {
    await db.closeDb();
    await db.initDb();
    await ensureSchemaMigrations();
    await seedReferenceData();

    // Auto-assignment specialty matching
    const elecTeam = await autoAssignTeam('Electrical');
    assert.equal(elecTeam.name, 'Electrical Team');
    const washroomTeam = await autoAssignTeam('Washroom');
    assert.equal(washroomTeam.name, 'Plumbing Team');
    const projTeam = await autoAssignTeam('Projector/AV');
    assert.equal(projTeam.name, 'IT Team');
    const fallbackTeam = await autoAssignTeam('Other');
    assert.equal(fallbackTeam.name, 'Facilities Team');

    // SLA deadline calculation uses sla_rules table (Electrical Critical = 1h)
    const beforeMs = Date.now();
    const critDeadline = await calculateSlaDeadline('Electrical', 'Critical');
    const diffHours = (new Date(critDeadline).getTime() - beforeMs) / (1000 * 60 * 60);
    assert.ok(diffHours > 0.9 && diffHours < 1.1, `Expected ~1h SLA, got ${diffHours}`);

    // Fallback heuristic (Other Low = 48h)
    const lowDeadline = await calculateSlaDeadline('Other', 'Low');
    const lowHours = (new Date(lowDeadline).getTime() - beforeMs) / (1000 * 60 * 60);
    assert.ok(lowHours > 47.9 && lowHours < 48.1, `Expected ~48h SLA, got ${lowHours}`);

    // Duplicate detection setup
    const userRes = await db.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id`,
      ['Test Student', 'dup@campus.edu', 'hash', 'STUDENT']
    );
    const locRes = await db.query(
      `SELECT r.id as room_id, f.id as floor_id, b.id as building_id
       FROM rooms r JOIN floors f ON r.floor_id = f.id JOIN buildings b ON f.building_id = b.id
       WHERE b.code = 'AB-2' AND r.room_number = '305'`
    );
    const loc = locRes.rows[0];
    const assetRes = await db.query(
      `INSERT INTO assets (asset_id, name, category, room_id, qr_code_data, is_active)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      ['DUP-TEST-01', 'Test Projector', 'Projector/AV', loc.room_id, 'DUP-TEST-01', true]
    );

    const noDup = await checkForDuplicates(assetRes.rows[0].id, loc.room_id, 'Projector/AV');
    assert.equal(noDup.isDuplicate, false);

    const issRes = await db.query(
      `INSERT INTO issues (issue_code, student_id, asset_id, building_id, floor_id, room_id, category, severity, priority, description, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      ['#9001', userRes.rows[0].id, assetRes.rows[0].id, loc.building_id, loc.floor_id, loc.room_id, 'Projector/AV', 'High', 'HIGH', 'No lamp output', 'ASSIGNED']
    );

    // Same active asset triggers duplicate
    const assetDup = await checkForDuplicates(assetRes.rows[0].id, loc.room_id, 'Projector/AV');
    assert.equal(assetDup.isDuplicate, true);
    assert.equal(assetDup.primaryIssue.issue_code, '#9001');

    // Same room & category within 24h triggers duplicate even without asset
    const roomDup = await checkForDuplicates(null, loc.room_id, 'Projector/AV');
    assert.equal(roomDup.isDuplicate, true);

    // Different category in same room is NOT a duplicate
    const diffCat = await checkForDuplicates(null, loc.room_id, 'HVAC');
    assert.equal(diffCat.isDuplicate, false);

    // Closed issue is NOT a duplicate
    await db.query(`UPDATE issues SET status = 'CLOSED' WHERE id = $1`, [issRes.rows[0].id]);
    const closedCheck = await checkForDuplicates(assetRes.rows[0].id, loc.room_id, 'Projector/AV');
    assert.equal(closedCheck.isDuplicate, false);
  } finally {
    await db.closeDb();
    delete process.env.DB_CLIENT;
    delete process.env.SQLITE_PATH;
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
