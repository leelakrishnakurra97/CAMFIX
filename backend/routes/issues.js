const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const fs = require('fs');
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { verifyUploadedImage } = require('../middleware/upload');
const { calculatePriority } = require('../utils/priorityEngine');
const { checkForDuplicates } = require('../utils/duplicateDetector');
const { autoAssignTeam, calculateSlaDeadline } = require('../utils/assignmentEngine');
const {
  ALLOWED_CATEGORIES,
  ALLOWED_SEVERITIES,
  ALLOWED_PRIORITIES,
  ALLOWED_STATUSES,
  parsePositiveInt,
  parseOptionalPositiveInt,
  validateText,
  validateEnum,
  validateSafeUrl
} = require('../middleware/validate');

function cleanupFile(file) {
  if (file && file.path) {
    fs.unlink(file.path, () => {});
  }
}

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
    timeRemaining = diffMs < 0
      ? `Breached by ${hrs}h ${mins % 60}m`
      : `${hrs}h ${mins % 60}m left`;
  }

  return {
    ...issue,
    sla_status: slaStatus,
    sla_time_remaining: timeRemaining
  };
}

// POST /api/issues - Submit Issue Report
router.post('/', verifyToken, upload.single('image'), verifyUploadedImage, async (req, res, next) => {
  try {
    const category = validateEnum(req.body.category, ALLOWED_CATEGORIES, 'category', { caseInsensitive: true });
    const severity = validateEnum(req.body.severity, ALLOWED_SEVERITIES, 'severity', { caseInsensitive: true });
    const description = validateText(req.body.description, { fieldName: 'Description', minLength: 5, maxLength: 2000 });
    const buildingId = parsePositiveInt(req.body.building_id, 'building_id');
    const floorId = parsePositiveInt(req.body.floor_id, 'floor_id');
    const roomInput = validateText(req.body.room_id, { fieldName: 'Room', minLength: 1, maxLength: 30 });
    const assetId = parseOptionalPositiveInt(req.body.asset_id, 'asset_id');
    const customAsset = validateText(req.body.custom_asset, { fieldName: 'Asset', required: false, maxLength: 120 });
    const additionalNotes = validateText(req.body.additional_notes, { fieldName: 'Additional notes', required: false, maxLength: 500 });
    const studentId = req.user.id;

    // Validate building and floor hierarchy
    const floorCheck = await db.query(
      'SELECT id, building_id FROM floors WHERE id = $1 AND building_id = $2',
      [floorId, buildingId]
    );
    if (floorCheck.rows.length === 0) {
      cleanupFile(req.file);
      return res.status(400).json({ success: false, error: 'Selected floor does not belong to the selected building.' });
    }

    // Validate asset existence if provided
    if (assetId !== null) {
      const assetCheck = await db.query('SELECT id, is_active FROM assets WHERE id = $1', [assetId]);
      if (assetCheck.rows.length === 0) {
        cleanupFile(req.file);
        return res.status(400).json({ success: false, error: 'Referenced asset does not exist.' });
      }
      if (!assetCheck.rows[0].is_active) {
        cleanupFile(req.file);
        return res.status(400).json({ success: false, error: 'Referenced asset is inactive.' });
      }
    }

    // Resolve room_id (accept numeric room ID belonging to floor or room number string)
    let finalRoomId = null;
    if (/^\d+$/.test(roomInput)) {
      const roomById = await db.query('SELECT id FROM rooms WHERE id = $1 AND floor_id = $2', [parseInt(roomInput, 10), floorId]);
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

    const beforeImageUrl = req.file ? `/uploads/${req.file.filename}` : null;

    let fullDescription = description;
    if (customAsset) {
      fullDescription += `\n[Asset: ${customAsset}]`;
    }
    if (additionalNotes) {
      fullDescription += `\nNotes: ${additionalNotes}`;
    }

    const { priority, reason: priorityReason } = calculatePriority(category, severity, fullDescription);
    const duplicateCheck = await checkForDuplicates(assetId, finalRoomId, category, fullDescription);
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
            studentId,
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
        const isUniqueErr = err.code === '23505' ||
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
      [issue.id, studentId, req.user.name, 'REPORTED', null, initialStatus, `Report submitted by ${req.user.name}`]
    );

    if (assignedTeam && !duplicateCheck.isDuplicate) {
      await db.query(
        `INSERT INTO assignments (issue_id, team_id, status) VALUES ($1, $2, 'ASSIGNED')`,
        [issue.id, assignedTeam.id]
      );

      await db.query(
        `UPDATE issues SET status = 'ASSIGNED', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [issue.id]
      );
      issue.status = 'ASSIGNED';

      await db.query(
        `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [issue.id, null, 'CAMFIX Engine', 'AUTO_ASSIGNED', initialStatus, 'ASSIGNED', `Auto-assigned to ${assignedTeam.name}`]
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
        studentId,
        `Issue ${issue.issue_code} Submitted`,
        `Your issue report for ${category} has been received with priority ${priority}.`,
        'INFO',
        issue.id
      ]
    );

    res.status(201).json({
      success: true,
      issue: decorateSla(issue),
      duplicateCheck,
      priorityExplanation: { priority, reason: priorityReason }
    });
  } catch (err) {
    cleanupFile(req.file);
    next(err);
  }
});

// GET /api/issues - List issues with strict role-based visibility
router.get('/', verifyToken, async (req, res, next) => {
  try {
    const { status, priority, category, building_id, student_id, team_id, sla, search } = req.query;

    let sql = `
      SELECT i.*,
             u.name as student_name, u.email as student_email,
             b.code as building_code, b.name as building_name,
             f.floor_number, f.name as floor_name,
             r.room_number, r.name as room_name,
             a.asset_id as asset_code, a.name as asset_name,
             t.name as assigned_team_name, tech.name as technician_name,
             (SELECT COUNT(*) FROM issues dup WHERE dup.parent_issue_id = i.id) as dupe_count
      FROM issues i
      LEFT JOIN users u ON i.student_id = u.id
      LEFT JOIN buildings b ON i.building_id = b.id
      LEFT JOIN floors f ON i.floor_id = f.id
      LEFT JOIN rooms r ON i.room_id = r.id
      LEFT JOIN assets a ON i.asset_id = a.id
      LEFT JOIN assignments ass ON i.id = ass.issue_id
      LEFT JOIN maintenance_teams t ON ass.team_id = t.id
      LEFT JOIN users tech ON ass.technician_id = tech.id
      WHERE 1=1
    `;

    const params = [];

    // Ownership invariant: STUDENT can only ever list their own issues
    if (req.user.role === 'STUDENT') {
      params.push(req.user.id);
      sql += ` AND i.student_id = $${params.length}`;
    } else if (student_id) {
      const parsedStudentId = parsePositiveInt(student_id, 'student_id');
      params.push(parsedStudentId);
      sql += ` AND i.student_id = $${params.length}`;
    }

    if (team_id) {
      const parsedTeamId = parsePositiveInt(team_id, 'team_id');
      params.push(parsedTeamId);
      sql += ` AND ass.team_id = $${params.length}`;
    }

    if (status) {
      const validStatus = validateEnum(status, ALLOWED_STATUSES, 'status');
      params.push(validStatus);
      sql += ` AND i.status = $${params.length}`;
    }

    if (priority) {
      const validPriority = validateEnum(priority, ALLOWED_PRIORITIES, 'priority');
      params.push(validPriority);
      sql += ` AND i.priority = $${params.length}`;
    }

    if (category) {
      const validCategory = validateEnum(category, ALLOWED_CATEGORIES, 'category', { caseInsensitive: true });
      params.push(validCategory);
      sql += ` AND LOWER(i.category) = LOWER($${params.length})`;
    }

    if (building_id) {
      const parsedBuildingId = parsePositiveInt(building_id, 'building_id');
      params.push(parsedBuildingId);
      sql += ` AND i.building_id = $${params.length}`;
    }

    if (search) {
      const safeSearch = validateText(search, { fieldName: 'search', maxLength: 100 });
      params.push(`%${safeSearch.toLowerCase()}%`);
      sql += ` AND (LOWER(i.issue_code) LIKE $${params.length} OR LOWER(i.description) LIKE $${params.length} OR LOWER(i.category) LIKE $${params.length})`;
    }

    sql += ` ORDER BY CASE WHEN i.priority = 'CRITICAL' THEN 1 WHEN i.priority = 'HIGH' THEN 2 WHEN i.priority = 'MEDIUM' THEN 3 ELSE 4 END, i.created_at DESC`;

    const result = await db.query(sql, params);
    let issues = result.rows.map(decorateSla);

    if (sla) {
      const normalizedSla = String(sla).trim().toUpperCase();
      issues = issues.filter((i) => i.sla_status === normalizedSla);
    }

    // Do not expose reporter emails to non-admin students
    if (req.user.role === 'STUDENT') {
      issues = issues.map(({ student_email, ...rest }) => rest);
    }

    res.json({ success: true, issues });
  } catch (err) {
    next(err);
  }
});

// GET /api/issues/:id - Single issue detail with ownership check
router.get('/:id', verifyToken, async (req, res, next) => {
  try {
    const issueId = parsePositiveInt(req.params.id, 'issue id');

    const result = await db.query(`
      SELECT i.*,
             u.name as student_name, u.email as student_email,
             b.code as building_code, b.name as building_name,
             f.floor_number, f.name as floor_name,
             r.room_number, r.name as room_name,
             a.asset_id as asset_code, a.name as asset_name, a.qr_code_data,
             ass.team_id, ass.technician_id, t.name as assigned_team_name, tech.name as technician_name
      FROM issues i
      LEFT JOIN users u ON i.student_id = u.id
      LEFT JOIN buildings b ON i.building_id = b.id
      LEFT JOIN floors f ON i.floor_id = f.id
      LEFT JOIN rooms r ON i.room_id = r.id
      LEFT JOIN assets a ON i.asset_id = a.id
      LEFT JOIN assignments ass ON i.id = ass.issue_id
      LEFT JOIN maintenance_teams t ON ass.team_id = t.id
      LEFT JOIN users tech ON ass.technician_id = tech.id
      WHERE i.id = $1
    `, [issueId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Issue not found.' });
    }

    const issue = result.rows[0];
    const isStaff = req.user.role === 'ADMIN' || req.user.role === 'MAINTENANCE';

    if (!isStaff && issue.student_id !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Forbidden: you can only view your own issues.' });
    }

    const historyRes = await db.query(
      `SELECT * FROM issue_history WHERE issue_id = $1 ORDER BY timestamp ASC`,
      [issueId]
    );

    const duplicatesRes = await db.query(
      isStaff
        ? `SELECT id, issue_code, description, created_at, status FROM issues WHERE parent_issue_id = $1`
        : `SELECT id, issue_code, created_at, status FROM issues WHERE parent_issue_id = $1 AND student_id = $2`,
      isStaff ? [issueId] : [issueId, req.user.id]
    );

    res.json({
      success: true,
      issue: decorateSla(issue),
      timeline: historyRes.rows,
      linkedDuplicates: duplicatesRes.rows
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/issues/:id/status - Maintenance / Admin update issue status
router.patch(
  '/:id/status',
  verifyToken,
  requireRole('ADMIN', 'MAINTENANCE'),
  upload.single('resolution_image'),
  verifyUploadedImage,
  async (req, res, next) => {
    try {
      const issueId = parsePositiveInt(req.params.id, 'issue id');
      const status = validateEnum(req.body.status, ALLOWED_STATUSES, 'status', { required: false });
      const priority = validateEnum(req.body.priority, ALLOWED_PRIORITIES, 'priority', { required: false });
      const notes = validateText(req.body.notes, { fieldName: 'Notes', required: false, maxLength: 1000 });
      const teamId = parseOptionalPositiveInt(req.body.team_id, 'team_id');
      const technicianId = parseOptionalPositiveInt(req.body.technician_id, 'technician_id');
      const resolutionUrl = req.body.resolution_url ? validateSafeUrl(req.body.resolution_url) : null;

      const issueRes = await db.query('SELECT * FROM issues WHERE id = $1', [issueId]);
      if (issueRes.rows.length === 0) {
        cleanupFile(req.file);
        return res.status(404).json({ success: false, error: 'Issue not found.' });
      }

      const issue = issueRes.rows[0];
      const prevStatus = issue.status;
      let afterImageUrl = issue.after_image_url;

      if (req.file) {
        afterImageUrl = `/uploads/${req.file.filename}`;
      } else if (resolutionUrl) {
        afterImageUrl = resolutionUrl;
      }

      let nextStatus = status || prevStatus;
      let setResolvedAt = false;
      if (status === 'RESOLVED' || status === 'AWAITING_VERIFICATION') {
        nextStatus = 'AWAITING_VERIFICATION';
        setResolvedAt = true;
      }

      if (teamId !== null) {
        const teamCheck = await db.query('SELECT id FROM maintenance_teams WHERE id = $1', [teamId]);
        if (teamCheck.rows.length === 0) {
          cleanupFile(req.file);
          return res.status(400).json({ success: false, error: 'Referenced maintenance team does not exist.' });
        }
      }

      if (technicianId !== null) {
        const techCheck = await db.query(
          `SELECT id FROM users WHERE id = $1 AND role IN ('MAINTENANCE', 'ADMIN')`,
          [technicianId]
        );
        if (techCheck.rows.length === 0) {
          cleanupFile(req.file);
          return res.status(400).json({ success: false, error: 'Referenced technician does not exist or is not staff.' });
        }
      }

      if (setResolvedAt) {
        await db.query(
          `UPDATE issues
           SET status = $1,
               after_image_url = COALESCE($2, after_image_url),
               priority = COALESCE($3, priority),
               resolved_at = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $4`,
          [nextStatus, afterImageUrl, priority, issueId]
        );
      } else {
        await db.query(
          `UPDATE issues
           SET status = $1,
               after_image_url = COALESCE($2, after_image_url),
               priority = COALESCE($3, priority),
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $4`,
          [nextStatus, afterImageUrl, priority, issueId]
        );
      }

      if (teamId !== null || technicianId !== null) {
        const assCheck = await db.query('SELECT id FROM assignments WHERE issue_id = $1', [issueId]);
        if (assCheck.rows.length > 0) {
          await db.query(
            `UPDATE assignments SET team_id = COALESCE($1, team_id), technician_id = COALESCE($2, technician_id) WHERE issue_id = $3`,
            [teamId, technicianId, issueId]
          );
        } else {
          await db.query(
            `INSERT INTO assignments (issue_id, team_id, technician_id, assigned_by, status) VALUES ($1, $2, $3, $4, 'ASSIGNED')`,
            [issueId, teamId, technicianId, req.user.id]
          );
        }
      }

      await db.query(
        `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [issueId, req.user.id, req.user.name, `STATUS_UPDATE_${nextStatus}`, prevStatus, nextStatus, notes || `Status changed to ${nextStatus}`]
      );

      if (nextStatus === 'AWAITING_VERIFICATION') {
        await db.query(
          `INSERT INTO notifications (user_id, title, message, type, issue_id) VALUES ($1, $2, $3, $4, $5)`,
          [
            issue.student_id,
            `Action Required: Verify Issue ${issue.issue_code}`,
            `Technician has completed work for ${issue.category}. Please review proof and confirm.`,
            'VERIFICATION',
            issueId
          ]
        );
      }

      res.json({
        success: true,
        status: nextStatus,
        message: `Issue status updated to ${nextStatus}.`,
        after_image_url: afterImageUrl
      });
    } catch (err) {
      cleanupFile(req.file);
      next(err);
    }
  }
);

// POST /api/issues/:id/verify - Student resolution verification workflow
router.post('/:id/verify', verifyToken, requireRole('STUDENT'), async (req, res, next) => {
  try {
    const issueId = parsePositiveInt(req.params.id, 'issue id');
    const { confirmed } = req.body;

    if (typeof confirmed !== 'boolean') {
      return res.status(400).json({ success: false, error: 'confirmed must be a boolean.' });
    }

    const issueRes = await db.query('SELECT * FROM issues WHERE id = $1', [issueId]);
    if (issueRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Issue not found.' });
    }

    const issue = issueRes.rows[0];
    if (issue.student_id !== req.user.id) {
      return res.status(403).json({ success: false, error: 'Forbidden: you can only verify your own issues.' });
    }

    if (issue.status !== 'AWAITING_VERIFICATION') {
      return res.status(409).json({
        success: false,
        error: `Issue cannot be verified while status is ${issue.status}.`
      });
    }

    if (confirmed) {
      await db.query(
        `UPDATE issues SET status = 'CLOSED', updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [issueId]
      );

      await db.query(
        `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [issueId, req.user.id, req.user.name, 'STUDENT_VERIFIED_CLOSED', issue.status, 'CLOSED', 'Student verified resolution and closed the issue.']
      );

      res.json({ success: true, status: 'CLOSED', message: 'Issue verified and closed.' });
    } else {
      const reopenReason = validateText(req.body.reopen_reason, {
        fieldName: 'Reopening reason',
        minLength: 3,
        maxLength: 500
      });

      await db.query(
        `UPDATE issues SET status = 'REOPENED', reopen_count = reopen_count + 1, reopen_reason = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
        [reopenReason, issueId]
      );

      await db.query(
        `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [issueId, req.user.id, req.user.name, 'STUDENT_REOPENED', issue.status, 'REOPENED', `Student rejected resolution. Reason: ${reopenReason}`]
      );

      const assRes = await db.query('SELECT technician_id FROM assignments WHERE issue_id = $1', [issueId]);
      if (assRes.rows.length > 0 && assRes.rows[0].technician_id) {
        await db.query(
          `INSERT INTO notifications (user_id, title, message, type, issue_id) VALUES ($1, $2, $3, $4, $5)`,
          [assRes.rows[0].technician_id, `Issue ${issue.issue_code} Reopened`, `Student rejected resolution proof. Reason: ${reopenReason}`, 'WARNING', issueId]
        );
      }

      res.json({ success: true, status: 'REOPENED', message: 'Issue reopened for further action.' });
    }
  } catch (err) {
    next(err);
  }
});

module.exports = router;
