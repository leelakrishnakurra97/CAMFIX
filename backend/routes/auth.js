const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { verifyToken, signToken } = require('../middleware/auth');
const { validateEmail, validatePassword, validateText } = require('../middleware/validate');

// POST /api/auth/register - Public signup always creates STUDENT role
router.post('/register', async (req, res, next) => {
  try {
    const name = validateText(req.body.name, { fieldName: 'Name', minLength: 2, maxLength: 100 });
    const email = validateEmail(req.body.email);
    const password = validatePassword(req.body.password, { minLength: 8 });

    const existing = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'An account with this email already exists.' });
    }

    const password_hash = await bcrypt.hash(password, 10);
    // Security invariant: public registration must ALWAYS assign STUDENT.
    // ADMIN and MAINTENANCE accounts may only be created by an authenticated ADMIN or seed script.
    const role = 'STUDENT';

    const result = await db.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, $4) RETURNING id, name, email, role`,
      [name, email, password_hash, role]
    );

    const user = result.rows[0];
    const token = signToken({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role
    });

    res.status(201).json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', async (req, res, next) => {
  try {
    const email = validateEmail(req.body.email);
    const password = req.body.password;
    if (typeof password !== 'string' || !password) {
      return res.status(400).json({ success: false, error: 'Email and password are required.' });
    }

    const result = await db.query(
      'SELECT id, name, email, password_hash, role, team_id FROM users WHERE email = $1',
      [email]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const user = result.rows[0];
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, error: 'Invalid email or password.' });
    }

    const token = signToken({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      team_id: user.team_id
    });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        team_id: user.team_id
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', verifyToken, async (req, res, next) => {
  try {
    const result = await db.query(
      `SELECT u.id, u.name, u.email, u.role, u.team_id, t.name as team_name
       FROM users u
       LEFT JOIN maintenance_teams t ON u.team_id = t.id
       WHERE u.id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }

    res.json({ success: true, user: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
