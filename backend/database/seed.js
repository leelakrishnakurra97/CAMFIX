const bcrypt = require('bcryptjs');
const db = require('../src/config/db');
const fs = require('fs');
const path = require('path');
const QRCode = require('qrcode');
const { uploadsDir } = require('../src/middleware/upload');

async function ensureSchemaMigrations() {
  const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
  await db.exec(schemaSql);

  // Backward-compatible migration for existing databases missing resolved_at
  if (db.isSQLite()) {
    const cols = await db.query('PRAGMA table_info(issues)');
    const hasResolvedAt = cols.rows.some((c) => c.name === 'resolved_at');
    if (!hasResolvedAt) {
      await db.exec('ALTER TABLE issues ADD COLUMN resolved_at TEXT;');
    }
  } else {
    await db.exec('ALTER TABLE issues ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMP;');
  }
}

async function seedReferenceData() {
  // 1. Roles
  const roles = [
    ['STUDENT', 'Campus Student User'],
    ['MAINTENANCE', 'Campus Maintenance Staff Technician'],
    ['ADMIN', 'Campus Facility and System Administrator']
  ];
  for (const [name, description] of roles) {
    await db.query('INSERT INTO roles (name, description) VALUES ($1, $2) ON CONFLICT (name) DO NOTHING', [
      name,
      description
    ]);
  }

  // 2. Maintenance Teams
  const teams = [
    ['Electrical Team', 'Electrical', 'Handles electrical, wiring, lighting, and power outlets'],
    ['Plumbing Team', 'Plumbing', 'Handles water leaks, pipes, washroom fixtures, and pumps'],
    ['HVAC Team', 'HVAC', 'Handles air conditioning, ventilation, and heating systems'],
    ['IT Team', 'IT/Network', 'Handles projectors, network switches, AV equipment, and IT hardware'],
    ['Facilities Team', 'Furniture', 'Handles furniture, doors, windows, locks, and structural fixes']
  ];
  for (const [name, specialty, description] of teams) {
    const exists = await db.query('SELECT id FROM maintenance_teams WHERE name = $1', [name]);
    if (exists.rows.length === 0) {
      await db.query(
        'INSERT INTO maintenance_teams (name, category_specialty, description) VALUES ($1, $2, $3)',
        [name, specialty, description]
      );
    }
  }

  // 3. Buildings
  const buildings = [
    ['AB-1', 'Academic Block 1', 'Engineering and Technology Building'],
    ['AB-2', 'Academic Block 2', 'Sciences and Innovation Building'],
    ['MB', 'Main Building', 'Administrative and Central Offices'],
    ['LIBRARY', 'Central Library', 'Library, Study Halls and Digital Labs'],
    ['HOSTEL', 'Student Hostel Complex', 'Residential Block A and B'],
    ['SJT', 'Silver Jubilee Tower', 'Academic and Research Tower'],
    ['PRP', 'PRP Building', 'Engineering and Technology Block'],
    ['SMV', 'SMV Building', 'Sciences and Humanities Building']
  ];
  for (const [code, name, description] of buildings) {
    await db.query(
      'INSERT INTO buildings (code, name, description) VALUES ($1, $2, $3) ON CONFLICT (code) DO NOTHING',
      [code, name, description]
    );
  }

  // 4. Floors 0 to 10 for every building
  const allBuildings = await db.query('SELECT id, code FROM buildings');
  for (const bldg of allBuildings.rows) {
    for (let fNum = 0; fNum <= 10; fNum++) {
      const fName = fNum === 0 ? 'Ground Floor' : `Floor ${fNum}`;
      await db.query(
        'INSERT INTO floors (building_id, floor_number, name) VALUES ($1, $2, $3) ON CONFLICT (building_id, floor_number) DO NOTHING',
        [bldg.id, fNum, fName]
      );
    }
  }

  // 5. Key Campus Rooms
  const buildingMap = new Map(allBuildings.rows.map((b) => [b.code, b.id]));
  const roomSpecs = [
    ['AB-2', 3, '305', 'Lecture Hall 305'],
    ['AB-2', 3, '306', 'Computer Lab 306'],
    ['AB-1', 1, '102', 'Seminar Hall 102'],
    ['MB', 1, '101', 'Reception Lobby'],
    ['LIBRARY', 2, '201', 'Reading Room A'],
    ['HOSTEL', 0, 'A-10', 'Washroom Block A']
  ];

  for (const [bCode, fNum, rNum, rName] of roomSpecs) {
    const bId = buildingMap.get(bCode);
    if (!bId) continue;
    const flRes = await db.query('SELECT id FROM floors WHERE building_id = $1 AND floor_number = $2', [
      bId,
      fNum
    ]);
    if (flRes.rows.length === 0) continue;
    await db.query(
      'INSERT INTO rooms (floor_id, room_number, name) VALUES ($1, $2, $3) ON CONFLICT (floor_id, room_number) DO NOTHING',
      [flRes.rows[0].id, rNum, rName]
    );
  }

  // 6. Default SLA Rules
  const slaRules = [
    ['Electrical', 'Critical', 1, 0.5],
    ['Electrical', 'High', 4, 1],
    ['Electrical', 'Medium', 12, 3],
    ['Plumbing', 'Critical', 1, 0.5],
    ['Plumbing', 'High', 2, 0.5],
    ['HVAC', 'High', 8, 2],
    ['Projector/AV', 'High', 6, 1.5],
    ['IT/Network', 'Medium', 12, 3],
    ['Washroom', 'High', 4, 1],
    ['Safety', 'Critical', 1, 0.5],
    ['Furniture', 'Low', 48, 12]
  ];
  for (const [category, severity, resHours, warnHours] of slaRules) {
    await db.query(
      `INSERT INTO sla_rules (category, severity, resolution_hours, warning_hours)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (category, severity) DO NOTHING`,
      [category, severity, resHours, warnHours]
    );
  }
}

async function seedDemoData() {
  const existingUsers = await db.query('SELECT COUNT(*) as count FROM users');
  if (parseInt(existingUsers.rows[0].count, 10) > 0) {
    console.log('Users already exist. Skipping demo seed.');
    return;
  }

  const demoUserPassword = process.env.DEMO_USER_PASSWORD;
  const demoAdminPassword = process.env.DEMO_ADMIN_PASSWORD;

  if (
    (!demoUserPassword || demoUserPassword.length < 8) &&
    (!demoAdminPassword || demoAdminPassword.length < 8)
  ) {
    console.warn(
      'DEMO_MODE=true, but neither DEMO_USER_PASSWORD nor DEMO_ADMIN_PASSWORD (min 8 chars) is set. Skipping demo user seeding.'
    );
    return;
  }

  const teamRows = await db.query('SELECT id, name FROM maintenance_teams');
  const teamMap = new Map(teamRows.rows.map((t) => [t.name, t.id]));

  const createdUsers = new Map();

  if (demoUserPassword && demoUserPassword.length >= 8) {
    const userHash = await bcrypt.hash(demoUserPassword, 10);
    const nonAdminUsers = [
      ['Alex Rivera', 'student@campus.edu', userHash, 'STUDENT', null],
      ['Sarah Chen', 'student2@campus.edu', userHash, 'STUDENT', null],
      [
        'Mike Electrician',
        'tech.electrical@campus.edu',
        userHash,
        'MAINTENANCE',
        teamMap.get('Electrical Team') || null
      ],
      ['David Tech', 'tech.it@campus.edu', userHash, 'MAINTENANCE', teamMap.get('IT Team') || null],
      ['Tom HVAC', 'tech.hvac@campus.edu', userHash, 'MAINTENANCE', teamMap.get('HVAC Team') || null]
    ];

    for (const u of nonAdminUsers) {
      const res = await db.query(
        'INSERT INTO users (name, email, password_hash, role, team_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, email',
        u
      );
      createdUsers.set(res.rows[0].email, res.rows[0].id);
    }
    console.log('Seeded non-admin demo accounts (password from DEMO_USER_PASSWORD).');
  } else {
    console.warn('Skipping non-admin demo accounts: set DEMO_USER_PASSWORD (min 8 chars).');
  }

  if (demoAdminPassword && demoAdminPassword.length >= 8) {
    const adminHash = await bcrypt.hash(demoAdminPassword, 10);
    const res = await db.query(
      'INSERT INTO users (name, email, password_hash, role, team_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, email',
      ['Campus Admin', 'admin@campus.edu', adminHash, 'ADMIN', null]
    );
    createdUsers.set(res.rows[0].email, res.rows[0].id);
    console.log('Seeded demo admin account (password from DEMO_ADMIN_PASSWORD).');
  } else {
    console.warn(
      'Skipping demo admin account: set DEMO_ADMIN_PASSWORD (min 8 chars). Never use a public password for admin.'
    );
  }

  // Helper to locate room IDs cleanly without hardcoded IDs
  async function findRoom(bCode, fNum, rNum) {
    const res = await db.query(
      `SELECT r.id as room_id, f.id as floor_id, b.id as building_id
       FROM rooms r
       JOIN floors f ON r.floor_id = f.id
       JOIN buildings b ON f.building_id = b.id
       WHERE b.code = $1 AND f.floor_number = $2 AND r.room_number = $3`,
      [bCode, fNum, rNum]
    );
    return res.rows[0] || null;
  }

  const loc305 = await findRoom('AB-2', 3, '305');
  const loc306 = await findRoom('AB-2', 3, '306');
  const loc102 = await findRoom('AB-1', 1, '102');
  const loc101 = await findRoom('MB', 1, '101');
  const loc201 = await findRoom('LIBRARY', 2, '201');
  const locA10 = await findRoom('HOSTEL', 0, 'A-10');

  const qrUploadsDir = path.join(uploadsDir, 'qrcodes');
  if (!fs.existsSync(qrUploadsDir)) {
    fs.mkdirSync(qrUploadsDir, { recursive: true });
  }

  const assetsData = [
    {
      id: 'AB2-305-P01',
      name: 'UltraHD Overhead Projector',
      category: 'Projector/AV',
      room_id: loc305?.room_id
    },
    { id: 'AB2-305-AC1', name: 'Dual Inverter AC Unit', category: 'HVAC', room_id: loc305?.room_id },
    {
      id: 'AB2-306-E01',
      name: 'Main Power Outlet Distribution Box',
      category: 'Electrical',
      room_id: loc306?.room_id
    },
    { id: 'AB1-102-L01', name: 'Ceiling Lighting Panel', category: 'Electrical', room_id: loc102?.room_id },
    {
      id: 'MB-101-W01',
      name: 'RO Water Dispenser and Cooler',
      category: 'Plumbing',
      room_id: loc101?.room_id
    },
    { id: 'LIB-201-F01', name: 'High-Speed Ceiling Fan', category: 'Furniture', room_id: loc201?.room_id },
    {
      id: 'HOSTEL-A10-W01',
      name: 'Washroom Sensor Flush Unit',
      category: 'Washroom',
      room_id: locA10?.room_id
    }
  ].filter((a) => a.room_id);

  const assetIds = new Map();
  for (const a of assetsData) {
    const qrPath = path.join(qrUploadsDir, `${a.id}.png`);
    const qrPayload = JSON.stringify({ asset_id: a.id, name: a.name, category: a.category });
    await QRCode.toFile(qrPath, qrPayload, { width: 300, margin: 2 });

    const existing = await db.query('SELECT id FROM assets WHERE asset_id = $1', [a.id]);
    if (existing.rows.length > 0) {
      assetIds.set(a.id, existing.rows[0].id);
    } else {
      const res = await db.query(
        `INSERT INTO assets (asset_id, name, category, room_id, qr_code_data, is_active)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [a.id, a.name, a.category, a.room_id, a.id, true]
      );
      assetIds.set(a.id, res.rows[0].id);
    }
  }

  const student1Id = createdUsers.get('student@campus.edu');
  const student2Id = createdUsers.get('student2@campus.edu') || student1Id;
  const electTechId = createdUsers.get('tech.electrical@campus.edu') || null;
  const adminId = createdUsers.get('admin@campus.edu') || null;

  if (!student1Id) {
    return;
  }

  const sampleElecExists = fs.existsSync(
    path.join(__dirname, '..', '..', 'frontend', 'src', 'assets', 'sample_electrical.jpg')
  );
  const sampleElecUrl = sampleElecExists ? '/src/assets/sample_electrical.jpg' : null;

  const issue1Sla = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const iss1 = await db.query(
    `INSERT INTO issues (
      issue_code, student_id, asset_id, building_id, floor_id, room_id, category, severity, priority,
      priority_reason, description, status, sla_deadline, before_image_url
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING id`,
    [
      '#1001',
      student1Id,
      assetIds.get('AB2-306-E01') || null,
      loc306.building_id,
      loc306.floor_id,
      loc306.room_id,
      'Electrical',
      'Critical',
      'CRITICAL',
      'CRITICAL priority assigned: Safety keywords detected (wire, spark, exposed). Immediate hazard response required.',
      'Exposed live wire detected near Lab 306 rack 4. Sparks visible.',
      'IN_PROGRESS',
      issue1Sla,
      sampleElecUrl
    ]
  );
  const iss1Id = iss1.rows[0].id;

  await db.query(
    `INSERT INTO assignments (issue_id, team_id, technician_id, assigned_by, status) VALUES ($1, $2, $3, $4, 'ACCEPTED')`,
    [iss1Id, teamMap.get('Electrical Team') || null, electTechId, adminId]
  );
  await db.query(
    `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [iss1Id, student1Id, 'Alex Rivera', 'REPORTED', null, 'REPORTED', 'Issue reported by student']
  );
  await db.query(
    `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      iss1Id,
      electTechId,
      'Mike Electrician',
      'ACCEPTED',
      'ASSIGNED',
      'IN_PROGRESS',
      'Technician accepted assignment and arrived on site'
    ]
  );

  const issue2Sla = new Date(Date.now() + 90 * 60 * 1000).toISOString();
  await db.query(
    `INSERT INTO issues (
      issue_code, student_id, asset_id, building_id, floor_id, room_id, category, severity, priority,
      priority_reason, description, status, sla_deadline
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      '#1002',
      student2Id,
      assetIds.get('MB-101-W01') || null,
      loc101.building_id,
      loc101.floor_id,
      loc101.room_id,
      'Plumbing',
      'High',
      'HIGH',
      'HIGH priority assigned: Critical facility category (Plumbing) with high operational impact.',
      'Water dispenser leaking onto reception floor creating a slip hazard.',
      'VERIFIED',
      issue2Sla
    ]
  );

  const iss3 = await db.query(
    `INSERT INTO issues (
      issue_code, student_id, asset_id, building_id, floor_id, room_id, category, severity, priority,
      priority_reason, description, status, resolved_at
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, CURRENT_TIMESTAMP) RETURNING id`,
    [
      '#1003',
      student1Id,
      assetIds.get('HOSTEL-A10-W01') || null,
      locA10.building_id,
      locA10.floor_id,
      locA10.room_id,
      'Washroom',
      'High',
      'HIGH',
      'HIGH priority assigned: Critical facility category (Washroom) with high operational impact.',
      'Automatic sensor flush failure in Hostel Block A washroom.',
      'AWAITING_VERIFICATION'
    ]
  );
  const iss3Id = iss3.rows[0].id;

  await db.query(
    `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [iss3Id, student1Id, 'Alex Rivera', 'REPORTED', null, 'REPORTED', 'Reported flush sensor issue']
  );
  await db.query(
    `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      iss3Id,
      electTechId,
      'Mike Electrician',
      'RESOLVED',
      'IN_PROGRESS',
      'AWAITING_VERIFICATION',
      'Replaced solenoid valve and verified flow. Ready for student verification.'
    ]
  );

  await db.query(
    `INSERT INTO notifications (user_id, title, message, type, issue_id, is_read) VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      student1Id,
      'Verification Needed',
      'Issue #1003 has been marked resolved. Please review and confirm.',
      'VERIFICATION',
      iss3Id,
      false
    ]
  );

  if (electTechId) {
    await db.query(
      `INSERT INTO notifications (user_id, title, message, type, issue_id, is_read) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        electTechId,
        'Critical Issue Assigned',
        'Critical issue #1001 in AB-2 Room 306 is assigned to your team.',
        'CRITICAL',
        iss1Id,
        true
      ]
    );
  }

  if (adminId) {
    await db.query(
      `INSERT INTO notifications (user_id, title, message, type, issue_id, is_read) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        adminId,
        'SLA Warning Alert',
        'Issue #1001 is within 30 minutes of its SLA deadline.',
        'WARNING',
        iss1Id,
        false
      ]
    );
  }

  console.log('Demo assets, issues, history, and notifications seeded.');
}

async function seed() {
  console.log('Initializing database schema...');
  await db.initDb();
  await ensureSchemaMigrations();
  await seedReferenceData();
  console.log('Reference data ready.');

  if (process.env.DEMO_MODE === 'true') {
    console.log('DEMO_MODE=true detected. Running demo seed...');
    await seedDemoData();
  } else {
    console.log('DEMO_MODE is not enabled. Skipping demo accounts and sample issues.');
  }
}

if (require.main === module) {
  require('dotenv').config();
  seed()
    .then(async () => {
      await db.closeDb();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error('Database initialization/seeding failed:', err.message);
      await db.closeDb().catch(() => {});
      process.exit(1);
    });
}

module.exports = seed;
module.exports.ensureSchemaMigrations = ensureSchemaMigrations;
module.exports.seedReferenceData = seedReferenceData;
module.exports.seedDemoData = seedDemoData;
