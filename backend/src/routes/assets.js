const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const assetsController = require('../controllers/assetsController');

router.get('/', verifyToken, assetsController.listAssets);
router.get('/qr/:qrCode', verifyToken, assetsController.lookupByQr);
router.get('/:assetId/qr.png', verifyToken, assetsController.getQrImage);
router.post('/', verifyToken, requireRole('ADMIN'), assetsController.createAsset);
router.patch('/:id/status', verifyToken, requireRole('ADMIN'), assetsController.updateAssetStatus);

module.exports = router;
