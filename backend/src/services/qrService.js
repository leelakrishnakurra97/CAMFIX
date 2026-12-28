const QRCode = require('qrcode');

async function generateQrBuffer(assetId, assetName, category) {
  const payload = JSON.stringify({
    asset_id: assetId,
    name: assetName,
    category
  });

  return QRCode.toBuffer(payload, {
    type: 'png',
    width: 400,
    margin: 2,
    color: {
      dark: '#0f172a',
      light: '#ffffff'
    }
  });
}

module.exports = {
  generateQrBuffer
};
