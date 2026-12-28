const db = require('../config/db');
const { generateQrBuffer } = require('../services/qrService');
const {
  ALLOWED_CATEGORIES,
  parsePositiveInt,
  validateAssetCode,
  validateText,
  validateEnum
} = require('../middleware/validate');

async function listAssets(req, res, next) {
  try {
    const result = await db.query(`
      SELECT a.*, r.room_number, r.name as room_name, f.floor_number, f.name as floor_name,
             b.code as building_code, b.name as building_name
      FROM assets a
      JOIN rooms r ON a.room_id = r.id
      JOIN floors f ON r.floor_id = f.id
      JOIN buildings b ON f.building_id = b.id
      ORDER BY a.created_at DESC
    `);
    res.json({ success: true, assets: result.rows });
  } catch (err) {
    next(err);
  }
}

async function lookupByQr(req, res, next) {
  try {
    const qrCode = validateText(req.params.qrCode, { fieldName: 'QR code', minLength: 1, maxLength: 100 });
    const result = await db.query(
      `
      SELECT a.*, r.id as room_id, r.room_number, r.name as room_name,
             f.id as floor_id, f.floor_number, f.name as floor_name,
             b.id as building_id, b.code as building_code, b.name as building_name
      FROM assets a
      JOIN rooms r ON a.room_id = r.id
      JOIN floors f ON r.floor_id = f.id
      JOIN buildings b ON f.building_id = b.id
      WHERE a.asset_id = $1 OR a.qr_code_data = $1
    `,
      [qrCode]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'QR code not found or asset inactive.' });
    }

    const asset = result.rows[0];
    if (!asset.is_active) {
      return res.status(400).json({ success: false, error: 'This asset QR code has been disabled.' });
    }

    res.json({
      success: true,
      asset: {
        id: asset.id,
        asset_id: asset.asset_id,
        name: asset.name,
        category: asset.category,
        building: { id: asset.building_id, code: asset.building_code, name: asset.building_name },
        floor: { id: asset.floor_id, number: asset.floor_number, name: asset.floor_name },
        room: { id: asset.room_id, number: asset.room_number, name: asset.room_name }
      }
    });
  } catch (err) {
    next(err);
  }
}

async function createAsset(req, res, next) {
  try {
    const assetId = validateAssetCode(req.body.asset_id);
    const name = validateText(req.body.name, { fieldName: 'Asset name', minLength: 2, maxLength: 100 });
    const category = validateEnum(req.body.category, ALLOWED_CATEGORIES, 'category', {
      caseInsensitive: true
    });
    const roomId = parsePositiveInt(req.body.room_id, 'room_id');

    const roomCheck = await db.query('SELECT id FROM rooms WHERE id = $1', [roomId]);
    if (roomCheck.rows.length === 0) {
      return res.status(400).json({ success: false, error: 'Referenced room does not exist.' });
    }

    const existing = await db.query('SELECT id FROM assets WHERE asset_id = $1', [assetId]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, error: 'Asset ID already exists.' });
    }

    const result = await db.query(
      `INSERT INTO assets (asset_id, name, category, room_id, qr_code_data, is_active)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [assetId, name, category, roomId, assetId, true]
    );

    const qrImageUrl = `/api/assets/${encodeURIComponent(assetId)}/qr.png`;
    res.status(201).json({
      success: true,
      asset: { ...result.rows[0], qr_image_url: qrImageUrl }
    });
  } catch (err) {
    next(err);
  }
}

async function updateAssetStatus(req, res, next) {
  try {
    const id = parsePositiveInt(req.params.id, 'asset id');
    if (typeof req.body.is_active !== 'boolean') {
      return res.status(400).json({ success: false, error: 'is_active must be a boolean.' });
    }

    const existing = await db.query('SELECT id FROM assets WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Asset not found.' });
    }

    await db.query('UPDATE assets SET is_active = $1 WHERE id = $2', [req.body.is_active, id]);
    res.json({
      success: true,
      message: `Asset status updated to ${req.body.is_active ? 'Active' : 'Disabled'}.`
    });
  } catch (err) {
    next(err);
  }
}

async function getQrImage(req, res, next) {
  try {
    const assetId = validateAssetCode(req.params.assetId);
    const result = await db.query('SELECT asset_id, name, category FROM assets WHERE asset_id = $1', [
      assetId
    ]);

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Asset not found.' });
    }

    const asset = result.rows[0];
    const pngBuffer = await generateQrBuffer(asset.asset_id, asset.name, asset.category);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(pngBuffer);
  } catch (err) {
    next(err);
  }
}

module.exports = { listAssets, lookupByQr, createAsset, updateAssetStatus, getQrImage };
