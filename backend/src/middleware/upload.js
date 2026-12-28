const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { AppError } = require('./errorHandler');

const uploadsDir = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.join(__dirname, '..', '..', 'uploads');

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

const MAX_UPLOAD_MB = Math.min(Math.max(Number(process.env.UPLOAD_MAX_MB) || 5, 1), 10);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

const storage = multer.diskStorage({
  destination(req, file, cb) {
    cb(null, uploadsDir);
  },
  filename(req, file, cb) {
    const ext = MIME_TO_EXT[file.mimetype];
    if (!ext) {
      return cb(new AppError('Only JPEG, PNG, and WEBP image files are allowed.', 400, 'INVALID_FILE_TYPE'));
    }
    cb(null, `img-${crypto.randomUUID()}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  if (!MIME_TO_EXT[file.mimetype]) {
    return cb(
      new AppError('Only JPEG, PNG, and WEBP image files are allowed.', 400, 'INVALID_FILE_TYPE'),
      false
    );
  }
  const origExt = path.extname(file.originalname || '').toLowerCase();
  const validExts = ['.jpg', '.jpeg', '.png', '.webp'];
  if (origExt && !validExts.includes(origExt)) {
    return cb(new AppError('Invalid image file extension.', 400, 'INVALID_FILE_EXT'), false);
  }
  cb(null, true);
};

function hasValidMagicBytes(filePath, mimeType) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(12);
  let bytesRead;
  try {
    bytesRead = fs.readSync(fd, buf, 0, 12, 0);
  } finally {
    fs.closeSync(fd);
  }

  if (bytesRead < 3) return false;

  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      bytesRead >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    return (
      bytesRead >= 12 &&
      buf.slice(0, 4).toString('ascii') === 'RIFF' &&
      buf.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }

  return false;
}

function verifyUploadedImage(req, res, next) {
  if (!req.file) return next();

  try {
    if (!hasValidMagicBytes(req.file.path, req.file.mimetype)) {
      fs.unlink(req.file.path, () => {});
      return next(
        new AppError(
          'Uploaded file content does not match a valid JPEG, PNG, or WEBP image.',
          400,
          'INVALID_IMAGE_CONTENT'
        )
      );
    }
    return next();
  } catch (err) {
    if (req.file && req.file.path) {
      fs.unlink(req.file.path, () => {});
    }
    return next(err);
  }
}

const upload = multer({
  storage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1
  },
  fileFilter
});

module.exports = upload;
module.exports.verifyUploadedImage = verifyUploadedImage;
module.exports.hasValidMagicBytes = hasValidMagicBytes;
module.exports.MAX_UPLOAD_BYTES = MAX_UPLOAD_BYTES;
module.exports.uploadsDir = uploadsDir;
