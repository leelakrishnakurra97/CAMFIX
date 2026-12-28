const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const notificationsController = require('../controllers/notificationsController');

router.get('/', verifyToken, notificationsController.listNotifications);
router.patch('/:id/read', verifyToken, notificationsController.markRead);

module.exports = router;
