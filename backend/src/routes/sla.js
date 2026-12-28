const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const slaController = require('../controllers/slaController');

router.get('/rules', verifyToken, slaController.listRules);
router.post('/rules', verifyToken, requireRole('ADMIN'), slaController.upsertRule);
router.get('/breaches', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), slaController.listBreaches);

module.exports = router;
