const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const buildingsController = require('../controllers/buildingsController');

router.get('/', verifyToken, buildingsController.listBuildings);
router.post('/', verifyToken, requireRole('ADMIN'), buildingsController.createBuilding);
router.post('/:id/floors', verifyToken, requireRole('ADMIN'), buildingsController.createFloor);
router.post('/floors/:floorId/rooms', verifyToken, requireRole('ADMIN'), buildingsController.createRoom);

module.exports = router;
