const express = require('express');
const router = express.Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { verifyUploadedImage } = require('../middleware/upload');
const issuesController = require('../controllers/issuesController');

router.post('/', verifyToken, upload.single('image'), verifyUploadedImage, issuesController.submitIssue);
router.get('/', verifyToken, issuesController.listIssues);
router.get('/:id', verifyToken, issuesController.getIssue);
router.patch(
  '/:id/status',
  verifyToken,
  requireRole('ADMIN', 'MAINTENANCE'),
  upload.single('resolution_image'),
  verifyUploadedImage,
  issuesController.updateStatus
);
router.post('/:id/verify', verifyToken, requireRole('STUDENT'), issuesController.verifyResolution);

module.exports = router;
