const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const analyticsController = require('../controllers/analyticsController');

router.get('/dashboard', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), analyticsController.dashboard);
router.get('/campus-map', verifyToken, analyticsController.campusMap);

module.exports = router;
