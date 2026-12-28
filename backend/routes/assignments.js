const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const { parsePositiveInt, parseOptionalPositiveInt } = require('../middleware/validate');

// GET /api/assignments - List assignments (Admin & Maintenance only)
router.get('/', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT ass.*, i.issue_code, i.category, i.priority, i.status as issue_status,
             t.name as team_name, tech.name as technician_name, admin.name as assigned_by_name
      FROM assignments ass
      JOIN issues i ON ass.issue_id = i.id
      LEFT JOIN maintenance_teams t ON ass.team_id = t.id
      LEFT JOIN users tech ON ass.technician_id = tech.id
      LEFT JOIN users admin ON ass.assigned_by = admin.id
      ORDER BY ass.assigned_at DESC
    `);
    res.json({ success: true, assignments: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/assignments - Admin assign team/tech to issue
router.post('/', verifyToken, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const issueId = parsePositiveInt(req.body.issue_id, 'issue_id');
    const teamId = parseOptionalPositiveInt(req.body.team_id, 'team_id');
    const technicianId = parseOptionalPositiveInt(req.body.technician_id, 'technician_id');

    if (teamId === null && technicianId === null) {
      return res.status(400).json({ success: false, error: 'Either team_id or technician_id is required.' });
    }

    const issueRes = await db.query('SELECT id, status FROM issues WHERE id = $1', [issueId]);
    if (issueRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Issue not found.' });
    }

    if (teamId !== null) {
      const teamCheck = await db.query('SELECT id FROM maintenance_teams WHERE id = $1', [teamId]);
      if (teamCheck.rows.length === 0) {
        return res.status(400).json({ success: false, error: 'Referenced maintenance team does not exist.' });
      }
    }

    if (technicianId !== null) {
      const techCheck = await db.query(
        `SELECT id FROM users WHERE id = $1 AND role IN ('MAINTENANCE', 'ADMIN')`,
        [technicianId]
      );
      if (techCheck.rows.length === 0) {
        return res.status(400).json({ success: false, error: 'Referenced technician does not exist or is not staff.' });
      }
    }

    const previousStatus = issueRes.rows[0].status;
    const existing = await db.query('SELECT id FROM assignments WHERE issue_id = $1', [issueId]);

    if (existing.rows.length > 0) {
      await db.query(
        `UPDATE assignments SET team_id = $1, technician_id = $2, assigned_by = $3, assigned_at = CURRENT_TIMESTAMP, status = 'ASSIGNED' WHERE issue_id = $4`,
        [teamId, technicianId, req.user.id, issueId]
      );
    } else {
      await db.query(
        `INSERT INTO assignments (issue_id, team_id, technician_id, assigned_by, status) VALUES ($1, $2, $3, $4, 'ASSIGNED')`,
        [issueId, teamId, technicianId, req.user.id]
      );
    }

    await db.query(`UPDATE issues SET status = 'ASSIGNED', updated_at = CURRENT_TIMESTAMP WHERE id = $1`, [issueId]);

    await db.query(
      `INSERT INTO issue_history (issue_id, actor_id, actor_name, action, previous_status, new_status, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [issueId, req.user.id, req.user.name, 'MANUAL_ASSIGNMENT', previousStatus, 'ASSIGNED', 'Assigned manually by Administrator']
    );

    res.json({ success: true, message: 'Assignment saved successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
