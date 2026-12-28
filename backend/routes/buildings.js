const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');
const { parsePositiveInt, validateText } = require('../middleware/validate');

// GET /api/buildings - Authenticated users can read building hierarchy
router.get('/', verifyToken, async (req, res, next) => {
  try {
    const buildingsRes = await db.query('SELECT * FROM buildings ORDER BY code ASC');
    const floorsRes = await db.query('SELECT * FROM floors ORDER BY floor_number ASC');
    const roomsRes = await db.query('SELECT * FROM rooms ORDER BY room_number ASC');

    const buildings = buildingsRes.rows.map((b) => {
      const bFloors = floorsRes.rows
        .filter((f) => f.building_id === b.id)
        .map((f) => {
          const fRooms = roomsRes.rows.filter((r) => r.floor_id === f.id);
          return { ...f, rooms: fRooms };
        });
      return { ...b, floors: bFloors };
    });

    res.json({ success: true, buildings });
  } catch (err) {
    next(err);
  }
});

// POST /api/buildings (Admin)
router.post('/', verifyToken, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const code = validateText(req.body.code, { fieldName: 'Building code', minLength: 1, maxLength: 20 });
    const name = validateText(req.body.name, { fieldName: 'Building name', minLength: 2, maxLength: 100 });
    const description = validateText(req.body.description, { fieldName: 'Description', required: false, maxLength: 500 });

    const result = await db.query(
      'INSERT INTO buildings (code, name, description) VALUES ($1, $2, $3) RETURNING *',
      [code.toUpperCase(), name, description]
    );
    res.status(201).json({ success: true, building: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// POST /api/buildings/:id/floors (Admin)
router.post('/:id/floors', verifyToken, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const buildingId = parsePositiveInt(req.params.id, 'building id');
    const floorNumber = Number(req.body.floor_number);
    if (!Number.isInteger(floorNumber) || floorNumber < -5 || floorNumber > 150) {
      return res.status(400).json({ success: false, error: 'floor_number must be an integer between -5 and 150.' });
    }
    const name = validateText(req.body.name, { fieldName: 'Floor name', minLength: 1, maxLength: 50 });

    const bldgCheck = await db.query('SELECT id FROM buildings WHERE id = $1', [buildingId]);
    if (bldgCheck.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Building not found.' });
    }

    const result = await db.query(
      'INSERT INTO floors (building_id, floor_number, name) VALUES ($1, $2, $3) RETURNING *',
      [buildingId, floorNumber, name]
    );
    res.status(201).json({ success: true, floor: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// POST /api/buildings/floors/:floorId/rooms (Admin)
router.post('/floors/:floorId/rooms', verifyToken, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const floorId = parsePositiveInt(req.params.floorId, 'floor id');
    const roomNumber = validateText(req.body.room_number, { fieldName: 'Room number', minLength: 1, maxLength: 20 });
    const name = validateText(req.body.name, { fieldName: 'Room name', minLength: 1, maxLength: 100 });

    const floorCheck = await db.query('SELECT id FROM floors WHERE id = $1', [floorId]);
    if (floorCheck.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Floor not found.' });
    }

    const result = await db.query(
      'INSERT INTO rooms (floor_id, room_number, name) VALUES ($1, $2, $3) RETURNING *',
      [floorId, roomNumber, name]
    );
    res.status(201).json({ success: true, room: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
