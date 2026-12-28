const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const {
  ALLOWED_ROLES,
  parsePositiveInt,
  parseOptionalPositiveInt,
  validateEmail,
  validatePassword,
  validateText,
  validateEnum
} = require('../middleware/validate');

// GET /api/users (Admin gets full roster including email; Maintenance gets staff roster without personal emails)
router.get('/', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), async (req, res, next) => {
  try {
    const isAdmin = req.user.role === 'ADMIN';
    const sql = isAdmin
      ? `SELECT u.id, u.name, u.email, u.role, u.team_id, t.name as team_name, u.created_at
         FROM users u
         LEFT JOIN maintenance_teams t ON u.team_id = t.id
         ORDER BY u.created_at DESC`
      : `SELECT u.id, u.name, u.role, u.team_id, t.name as team_name, u.created_at
         FROM users u
         LEFT JOIN maintenance_teams t ON u.team_id = t.id
         WHERE u.role IN ('MAINTENANCE', 'ADMIN')
         ORDER BY u.created_at DESC`;

    const result = await db.query(sql);
    res.json({ success: true, users: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/users (Admin only: create STUDENT, MAINTENANCE, or ADMIN accounts)
router.post('/', verifyToken, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const name = validateText(req.body.name, { fieldName: 'Name', minLength: 2, maxLength: 100 });
    const email = validateEmail(req.body.email);
    const password = validatePassword(req.body.password, { minLength: 8 });
    const role = validateEnum(req.body.role || 'STUDENT', ALLOWED_ROLES, 'role');
    const team_id = parseOptionalPositiveInt(req.body.team_id, 'team_id');

    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    if (team_id !== null) {
      const teamCheck = await db.query('SELECT id FROM maintenance_teams WHERE id = $1', [team_id]);
      if (teamCheck.rows.length === 0) {
        return res.status(400).json({ success: false, error: 'Referenced maintenance team does not exist.' });
      }
    }

    const password_hash = await bcrypt.hash(password, 10);
    const result = await db.query(
      `INSERT INTO users (name, email, password_hash, role, team_id)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, name, email, role, team_id, created_at`,
      [name, email, password_hash, role, team_id]
    );

    res.status(201).json({ success: true, user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// GET /api/users/teams
router.get('/teams', verifyToken, async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM maintenance_teams ORDER BY name ASC');
    res.json({ success: true, teams: result.rows });
  } catch (err) {
    next(err);
  }
});

// PUT /api/users/:id/team (Admin only)
router.put('/:id/team', verifyToken, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const userId = parsePositiveInt(req.params.id, 'user id');
    const teamId = parseOptionalPositiveInt(req.body.team_id, 'team_id');

    const userCheck = await db.query('SELECT id FROM users WHERE id = $1', [userId]);
    if (userCheck.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    if (teamId !== null) {
      const teamCheck = await db.query('SELECT id FROM maintenance_teams WHERE id = $1', [teamId]);
      if (teamCheck.rows.length === 0) {
        return res.status(400).json({ success: false, error: 'Referenced maintenance team does not exist.' });
      }
    }

    await db.query('UPDATE users SET team_id = $1 WHERE id = $2', [teamId, userId]);
    res.json({ success: true, message: 'User team updated successfully.' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
