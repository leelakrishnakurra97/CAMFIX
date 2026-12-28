const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const assignmentsController = require('../controllers/assignmentsController');

router.get('/', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), assignmentsController.listAssignments);
router.post('/', verifyToken, requireRole('ADMIN'), assignmentsController.createOrUpdateAssignment);

module.exports = router;
