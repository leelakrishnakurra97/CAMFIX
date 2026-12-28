const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const usersController = require('../controllers/usersController');

router.get('/', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), usersController.listUsers);
router.post('/', verifyToken, requireRole('ADMIN'), usersController.createUser);
router.get('/teams', verifyToken, usersController.listTeams);
router.put('/:id/team', verifyToken, requireRole('ADMIN'), usersController.updateUserTeam);

module.exports = router;
