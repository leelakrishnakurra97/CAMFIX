const crypto = require('crypto');
const db = require('../config/db');
const { AppError } = require('../middleware/errorHandler');
const { calculatePriority } = require('../utils/priorityEngine');
const { checkForDuplicates } = require('../utils/duplicateDetector');
const { autoAssignTeam, calculateSlaDeadline } = require('../utils/assignmentEngine');

async function generateIssueCode(attempt = 0) {
  const result = await db.query('SELECT COALESCE(MAX(id), 0) as max_id FROM issues');
  const nextNum = parseInt(result.rows[0].max_id, 10) + 1001 + attempt;
  if (attempt >= 3) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `#${nextNum}-${suffix}`;
  }
  return `#${nextNum}`;
}

function decorateSla(issue) {
  let slaStatus = 'ON TRACK';
  let timeRemaining = null;

  if (issue.sla_deadline && issue.status !== 'CLOSED' && issue.status !== 'RESOLVED') {
    const now = new Date();
    const deadline = new Date(issue.sla_deadline);
    const diffMs = deadline - now;

    if (diffMs <= 0) {
      slaStatus = 'BREACHED';
    } else if (diffMs <= 2 * 60 * 60 * 1000) {
      slaStatus = 'APPROACHING DEADLINE';
    }

    const mins = Math.floor(Math.abs(diffMs) / 60000);
    const hrs = Math.floor(mins / 60);
    timeRemaining = diffMs < 0 ? `Breached by ${hrs}h ${mins % 60}m` : `${hrs}h ${mins % 60}m left`;
  }

  return {
    ...issue,
    sla_status: slaStatus,
    sla_time_remaining: timeRemaining
  };
}

async function createIssue({
  user,
  category,
  severity,
  description,
  buildingId,
  floorId,
  roomInput,
  assetId,
  customAsset,
  additionalNotes,
  beforeImageUrl
}) {
  const floorCheck = await db.query('SELECT id, building_id FROM floors WHERE id = $1 AND building_id = $2', [
    floorId,
    buildingId
  ]);
  if (floorCheck.rows.length === 0) {
    throw new AppError('Selected floor does not belong to the selected building.', 400);
  }

  if (assetId !== null) {
    const assetCheck = await db.query('SELECT id, is_active FROM assets WHERE id = $1', [assetId]);
    if (assetCheck.rows.length === 0) {
      throw new AppError('Referenced asset does not exist.', 400);
    }
    if (!assetCheck.rows[0].is_active) {
      throw new AppError('Referenced asset is inactive.', 400);
    }
  }

  let finalRoomId = null;
  if (/^\d+$/.test(roomInput)) {
    const roomById = await db.query('SELECT id FROM rooms WHERE id = $1 AND floor_id = $2', [
      parseInt(roomInput, 10),
      floorId
    ]);
    if (roomById.rows.length > 0) {
      finalRoomId = roomById.rows[0].id;
    }
  }

  if (finalRoomId === null) {
    const existingRoom = await db.query(
      'SELECT id FROM rooms WHERE floor_id = $1 AND (LOWER(room_number) = LOWER($2) OR LOWER(name) = LOWER($2)) LIMIT 1',
      [floorId, roomInput]
    );
    if (existingRoom.rows.length > 0) {
      finalRoomId = existingRoom.rows[0].id;
    } else {
      const newRoom = await db.query(
        'INSERT INTO rooms (floor_id, room_number, name) VALUES ($1, $2, $3) RETURNING id',
        [floorId, roomInput.slice(0, 20), `Room ${roomInput.slice(0, 20)}`]
      );
      finalRoomId = newRoom.rows[0].id;
    }
  }

  let fullDescription = description;
  if (customAsset) fullDescription += `\n[Asset: ${customAsset}]`;
  if (additionalNotes) fullDescription += `\nNotes: ${additionalNotes}`;

  const { priority, reason: priorityReason } = calculatePriority(category, severity, fullDescription);
  const duplicateCheck = await checkForDuplicates(assetId, finalRoomId, category);
  const assignedTeam = await autoAssignTeam(category);
  const slaDeadline = await calculateSlaDeadline(category, severity);
  const initialStatus = duplicateCheck.isDuplicate ? 'VERIFIED' : 'REPORTED';

  let issue = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    const issueCode = await generateIssueCode(attempt);
    try {
      const insertRes = await db.query(
        `INSERT INTO issues (
          issue_code, student_id, asset_id, building_id, floor_id, room_id, category, severity,
          priority, priority_reason, description, before_image_url, status, is_duplicate,
          parent_issue_id, sla_deadline
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        RETURNING *`,
        [
          issueCode,
          user.id,
          assetId,
          buildingId,
          floorId,
          finalRoomId,
          category,
          severity,
          priority,
          priorityReason,
          fullDescription,
          beforeImageUrl,
          initialStatus,
          duplicateCheck.isDuplicate,
          duplicateCheck.isDuplicate ? duplicateCheck.primaryIssue.id : null,
          slaDeadline
        ]
      );
      issue = insertRes.rows[0];
      break;
    } catch (err) {
      const isUniqueErr =
        err.code === '23505' ||
        (typeof err.message === 'string' && err.message.includes('UNIQUE constraint failed'));
      if (!isUniqueErr || attempt === 4) {
        throw err;
      }
      lastErr = err;
    }
  }

  if (!issue) {
    throw lastErr || new Error('Could not generate unique issue code.');
  }

  await db.query(
    `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [issue.id, user.id, user.name, 'REPORTED', null, initialStatus, `Report submitted by ${user.name}`]
  );

  if (assignedTeam && !duplicateCheck.isDuplicate) {
    await db.query(`INSERT INTO assignments (issue_id, team_id, status) VALUES ($1, $2, 'ASSIGNED')`, [
      issue.id,
      assignedTeam.id
    ]);
    await db.query(`UPDATE issues SET status = 'ASSIGNED', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [
      issue.id
    ]);
    issue.status = 'ASSIGNED';

    await db.query(
      `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        issue.id,
        null,
        'CAMFIX Engine',
        'AUTO_ASSIGNED',
        initialStatus,
        'ASSIGNED',
        `Auto-assigned to ${assignedTeam.name}`
      ]
    );
  }

  if (priority === 'CRITICAL') {
    const staff = await db.query(`SELECT id FROM users WHERE role IN ('ADMIN', 'MAINTENANCE')`);
    for (const member of staff.rows) {
      await db.query(
        `INSERT INTO notifications (user_id, title, message, type, issue_id) VALUES ($1, $2, $3, $4, $5)`,
        [
          member.id,
          `CRITICAL ISSUE ${issue.issue_code}`,
          `CRITICAL priority issue reported: "${category}". Reason: ${priorityReason}`,
          'CRITICAL',
          issue.id
        ]
      );
    }
  }

  await db.query(
    `INSERT INTO notifications (user_id, title, message, type, issue_id) VALUES ($1, $2, $3, $4, $5)`,
    [
      user.id,
      `Issue ${issue.issue_code} Submitted`,
      `Your issue report for ${category} has been received with priority ${priority}.`,
      'INFO',
      issue.id
    ]
  );

  return {
    issue: decorateSla(issue),
    duplicateCheck,
    priorityExplanation: { priority, reason: priorityReason }
  };
}

async function validateTeamAndTechnician(teamId, technicianId) {
  if (teamId !== null) {
    const teamCheck = await db.query('SELECT id FROM maintenance_teams WHERE id = $1', [teamId]);
    if (teamCheck.rows.length === 0) {
      throw new AppError('Referenced maintenance team does not exist.', 400);
    }
  }

  if (technicianId !== null) {
    const techCheck = await db.query(
      `SELECT id FROM users WHERE id = $1 AND role IN ('MAINTENANCE', 'ADMIN')`,
      [technicianId]
    );
    if (techCheck.rows.length === 0) {
      throw new AppError('Referenced technician does not exist or is not staff.', 400);
    }
  }
}

module.exports = {
  decorateSla,
  createIssue,
  validateTeamAndTechnician
};
