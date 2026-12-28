/**
 * CAMFIX Live Camera QR Code Scanner and Asset Identification Engine
 * Supports Front Camera (user) and Back Camera (environment) stream switching via Html5Qrcode API
 */

const qrScanner = {
  activeAsset: null,
  html5QrCode: null,
  isScanning: false,

  async openScanner() {
    if (!auth.token) {
      app.showToast('Please sign in to scan asset QR codes', 'warning');
      app.toggleAuthModal();
      return;
    }
    app.openModal('qrScannerModal');
    this.renderSampleQrs();
    setTimeout(() => {
      this.startCamera('user');
    }, 300);
  },

  async startCamera(facingMode = 'user') {
    try {
      if (this.isScanning && this.html5QrCode) {
        await this.stopCamera();
      }

      if (typeof Html5Qrcode === 'undefined') {
        app.showToast('QR scanner library is still loading', 'info');
        return;
      }

      this.html5QrCode = new Html5Qrcode('qrReader');
      this.isScanning = true;

      const config = {
        fps: 10,
        qrbox: { width: 220, height: 220 }
      };

      await this.html5QrCode.start(
        { facingMode: facingMode },
        config,
        (decodedText) => {
          this.onQrCodeScanned(decodedText);
        },
        () => {}
      );

      app.showToast(`Camera active (${facingMode === 'user' ? 'Front Camera' : 'Back Camera'})`, 'info');
    } catch (err) {
      console.warn('Camera stream notice:', err);
      const qrReader = document.getElementById('qrReader');
      if (qrReader) {
        qrReader.innerHTML = `
          <div style="padding:2rem; text-align:center; color:#ffffff;">
            <strong style="display:block; font-size:0.95rem; margin-bottom:0.4rem;">Camera Permission Required</strong>
            <p style="font-size:0.84rem; color:#cbd5e1;">Allow camera access in your browser or choose a campus asset from the list.</p>
          </div>
        `;
      }
    }
  },

  async stopCamera() {
    if (this.html5QrCode && this.isScanning) {
      try {
        await this.html5QrCode.stop();
        this.html5QrCode.clear();
      } catch (err) {
        console.warn('Camera stop notice:', err);
      } finally {
        this.isScanning = false;
        this.html5QrCode = null;
      }
    }
  },

  async onQrCodeScanned(qrCodeText) {
    await this.stopCamera();
    app.closeModal('qrScannerModal');

    let assetId = qrCodeText.trim();
    try {
      const parsed = JSON.parse(qrCodeText);
      if (parsed.asset_id) assetId = parsed.asset_id;
    } catch (e) {
      // Raw asset identifier string
    }

    app.showToast(`QR code scanned: ${assetId}`, 'success');
    await this.processQrScan(assetId);
  },

  async renderSampleQrs() {
    const grid = document.getElementById('sampleQrGrid');
    if (!grid) return;
    grid.innerHTML = '<div class="state-box loading"><p>Loading campus assets...</p></div>';

    try {
      const res = await fetch('/api/assets', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();

      if (!data.success) {
        grid.innerHTML = `<div class="state-box error"><p>${app.escapeHtml(data.error || 'Failed to load assets.')}</p><button type="button" class="btn btn-outline-sm" onclick="qrScanner.renderSampleQrs()">Retry</button></div>`;
        return;
      }

      if (data.assets.length > 0) {
        grid.innerHTML = data.assets.map((a) => `
          <button type="button" class="qr-sample-item" onclick="qrScanner.selectQr('${app.escapeHtml(a.asset_id)}')">
            <strong>${app.escapeHtml(a.asset_id)}</strong>
            <div>${app.escapeHtml(a.name)}</div>
            <small class="text-sub">${app.escapeHtml(a.building_code)} | Room ${app.escapeHtml(a.room_number)}</small>
          </button>
        `).join('');
      } else {
        grid.innerHTML = '<div class="empty-state compact">No active asset QRs found</div>';
      }
    } catch (err) {
      grid.innerHTML = '<div class="state-box error"><p>Network error loading assets.</p><button type="button" class="btn btn-outline-sm" onclick="qrScanner.renderSampleQrs()">Retry</button></div>';
    }
  },

  async selectQr(assetId) {
    await this.stopCamera();
    app.closeModal('qrScannerModal');
    app.showToast(`Selected asset: ${assetId}`, 'info');
    await this.processQrScan(assetId);
  },

  async submitManualQr() {
    const input = document.getElementById('manualQrInput');
    const assetId = input.value.trim();
    if (!assetId) {
      app.showToast('Please enter an Asset ID', 'warning');
      return;
    }
    await this.selectQr(assetId);
    input.value = '';
  },

  async processQrScan(qrCode) {
    try {
      const res = await fetch(`/api/assets/qr/${encodeURIComponent(qrCode)}`, {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();

      if (data.success) {
        this.activeAsset = data.asset;
        app.showToast(`Asset "${data.asset.name}" identified`, 'success');
        await studentDashboard.openReportModalWithQr(data.asset);
      } else {
        app.showToast(data.error || 'QR code not recognized', 'error');
      }
    } catch (err) {
      app.showToast('Error verifying QR code', 'error');
    }
  }
};
