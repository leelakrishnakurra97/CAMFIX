const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const {
  ALLOWED_CATEGORIES,
  ALLOWED_SEVERITIES,
  validateEnum,
  validatePositiveNumber
} = require('../middleware/validate');

// GET /api/sla/rules - Get configured SLA rules
router.get('/rules', verifyToken, async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM sla_rules ORDER BY category, resolution_hours ASC');
    res.json({ success: true, rules: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/sla/rules - Create/Update SLA rule (Admin only)
router.post('/rules', verifyToken, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const category = validateEnum(req.body.category, ALLOWED_CATEGORIES, 'category', { caseInsensitive: true });
    const severity = validateEnum(req.body.severity, ALLOWED_SEVERITIES, 'severity', { caseInsensitive: true });
    const resolutionHours = validatePositiveNumber(req.body.resolution_hours, 'resolution_hours', { max: 720 });
    const warningHours = req.body.warning_hours !== undefined && req.body.warning_hours !== ''
      ? validatePositiveNumber(req.body.warning_hours, 'warning_hours', { max: 720 })
      : Math.max(0.25, Number((resolutionHours * 0.25).toFixed(2)));

    if (warningHours >= resolutionHours) {
      return res.status(400).json({
        success: false,
        error: 'warning_hours must be less than resolution_hours.'
      });
    }

    const existing = await db.query(
      'SELECT id FROM sla_rules WHERE LOWER(category) = LOWER($1) AND LOWER(severity) = LOWER($2)',
      [category, severity]
    );

    if (existing.rows.length > 0) {
      await db.query(
        'UPDATE sla_rules SET resolution_hours = $1, warning_hours = $2 WHERE id = $3',
        [resolutionHours, warningHours, existing.rows[0].id]
      );
    } else {
      await db.query(
        'INSERT INTO sla_rules (category, severity, resolution_hours, warning_hours) VALUES ($1, $2, $3, $4)',
        [category, severity, resolutionHours, warningHours]
      );
    }

    res.json({ success: true, message: 'SLA rule configured successfully.' });
  } catch (err) {
    next(err);
  }
});

// GET /api/sla/breaches - Get SLA breached issues (Admin & Maintenance only)
router.get('/breaches', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), async (req, res, next) => {
  try {
    const result = await db.query(`
      SELECT i.id, i.issue_code, i.category, i.priority, i.status, i.sla_deadline, i.created_at,
             b.code as building_code, r.room_number,
             t.name as team_name, tech.name as technician_name
      FROM issues i
      LEFT JOIN buildings b ON i.building_id = b.id
      LEFT JOIN rooms r ON i.room_id = r.id
      LEFT JOIN assignments ass ON i.id = ass.issue_id
      LEFT JOIN maintenance_teams t ON ass.team_id = t.id
      LEFT JOIN users tech ON ass.technician_id = tech.id
      WHERE i.status NOT IN ('CLOSED', 'RESOLVED')
        AND i.sla_deadline IS NOT NULL
      ORDER BY i.sla_deadline ASC
    `);

    const nowMs = Date.now();
    const breached = result.rows.filter((row) => new Date(row.sla_deadline).getTime() <= nowMs);

    res.json({ success: true, breached_issues: breached });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
