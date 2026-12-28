const QRCode = require('qrcode');
const path = require('path');
const fs = require('fs');
const { uploadsDir } = require('../middleware/upload');

async function generateQrImage(assetId, assetName, category) {
  const qrDir = path.join(uploadsDir, 'qrcodes');
  if (!fs.existsSync(qrDir)) {
    fs.mkdirSync(qrDir, { recursive: true });
  }

  const filename = `${assetId.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
  const filePath = path.join(qrDir, filename);

  const payload = JSON.stringify({
    asset_id: assetId,
    name: assetName,
    category
  });

  await QRCode.toFile(filePath, payload, {
    width: 400,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });

  return `/uploads/qrcodes/${filename}`;
}

module.exports = {
  generateQrImage
};
