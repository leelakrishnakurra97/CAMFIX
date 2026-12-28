/**
 * CAMFIX Student Dashboard Controller
 * Handles student issue reporting, QR pre-fill, duplicate detection, and verification
 */

const studentDashboard = {
  buildingsData: [],
  selectedQrAsset: null,

  async render(container) {
    const user = auth.user || { name: 'Student', role: 'STUDENT' };

    container.innerHTML = `
      <div class="dashboard-header">
        <div class="dash-title">
          <h1>Student Issue Portal</h1>
          <p>Welcome back, <strong>${app.escapeHtml(user.name)}</strong>. Report, track, and verify campus infrastructure fixes.</p>
        </div>
        <div class="dash-actions">
          <button type="button" class="btn btn-primary" onclick="studentDashboard.openReportModal()">Report New Issue</button>
        </div>
      </div>

      <div class="stats-grid" id="studentKpis">
        <div class="stat-card total-card">
          <div class="stat-info"><span class="stat-value" id="stTotal">0</span><span class="stat-label">My Reports</span></div>
        </div>
        <div class="stat-card open-card">
          <div class="stat-info"><span class="stat-value" id="stOpen">0</span><span class="stat-label">In Progress</span></div>
        </div>
        <div class="stat-card verify-card">
          <div class="stat-info"><span class="stat-value" id="stVerify">0</span><span class="stat-label">Awaiting Verification</span></div>
        </div>
        <div class="stat-card closed-card">
          <div class="stat-info"><span class="stat-value" id="stClosed">0</span><span class="stat-label">Closed Issues</span></div>
        </div>
      </div>

      <div id="studentVerificationAlerts"></div>

      <div class="glass-panel">
        <div class="panel-header">
          <h2 class="panel-title">My Infrastructure Reports</h2>
          <div class="panel-actions">
            <button type="button" class="btn btn-outline-sm" onclick="studentDashboard.loadStudentIssues()">Refresh</button>
          </div>
        </div>

        <div class="issue-grid" id="studentIssueGrid">
          <div class="state-box loading"><p>Loading your reports...</p></div>
        </div>
      </div>
    `;

    await this.loadBuildings();
    await this.loadStudentIssues();
  },

  async loadBuildings() {
    if (!auth.token) return;
    try {
      const res = await fetch('/api/buildings', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();
      if (data.success) {
        this.buildingsData = data.buildings;
        this.populateBuildingDropdown();
      }
    } catch (err) {
      console.error('Failed to load buildings:', err);
    }
  },

  populateBuildingDropdown() {
    const sel = document.getElementById('repBuilding');
    if (!sel) return;
    sel.innerHTML = '<option value="">Select Building</option>' +
      this.buildingsData.map((b) => `<option value="${b.id}">${app.escapeHtml(b.code)} - ${app.escapeHtml(b.name)}</option>`).join('');
  },

  onBuildingChange() {
    const bId = parseInt(document.getElementById('repBuilding').value, 10);
    const flSel = document.getElementById('repFloor');
    const rmInput = document.getElementById('repRoom');

    flSel.innerHTML = '<option value="">Select Floor</option>';
    rmInput.value = '';
    rmInput.disabled = true;

    if (!bId) {
      flSel.disabled = true;
      return;
    }

    const b = this.buildingsData.find((x) => x.id === bId);
    if (b && b.floors) {
      flSel.innerHTML += b.floors.map((f) => `<option value="${f.id}">${app.escapeHtml(f.name)}</option>`).join('');
      flSel.disabled = false;
    }
  },

  onFloorChange() {
    const fId = parseInt(document.getElementById('repFloor').value, 10);
    const rmInput = document.getElementById('repRoom');
    rmInput.disabled = !fId;
  },

  onSeverityChange(elem) {
    if (!elem) return;
    const val = (elem.value || 'medium').toLowerCase();
    elem.className = `severity-select severity-${val}`;
  },

  showReportError(message) {
    const el = document.getElementById('reportFormError');
    if (!el) return;
    if (!message) {
      el.textContent = '';
      el.style.display = 'none';
      return;
    }
    el.textContent = message;
    el.style.display = 'block';
  },

  async openReportModal() {
    if (!auth.token) {
      app.showToast('Please sign in to report an issue', 'warning');
      app.toggleAuthModal();
      return;
    }
    if (this.buildingsData.length === 0) {
      await this.loadBuildings();
    }
    this.selectedQrAsset = null;
    this.showReportError('');
    document.getElementById('qrAutoPopulatedBanner').style.display = 'none';
    document.getElementById('issueReportForm').reset();
    document.getElementById('imagePreviewBox').style.display = 'none';
    const repSev = document.getElementById('repSeverity');
    if (repSev) this.onSeverityChange(repSev);
    this.populateBuildingDropdown();
    document.getElementById('repFloor').disabled = true;
    document.getElementById('repRoom').disabled = true;
    app.openModal('reportIssueModal');
  },

  async openReportModalWithQr(asset) {
    await this.openReportModal();
    if (!auth.token) return;

    this.selectedQrAsset = asset;

    const banner = document.getElementById('qrAutoPopulatedBanner');
    const details = document.getElementById('qrBannerDetails');
    banner.style.display = 'flex';
    details.innerHTML = `<strong>${app.escapeHtml(asset.building.code)}</strong> | ${app.escapeHtml(asset.floor.name)} | Room ${app.escapeHtml(asset.room.number)} | <strong>${app.escapeHtml(asset.name)} (${app.escapeHtml(asset.asset_id)})</strong>`;

    const repBuilding = document.getElementById('repBuilding');
    repBuilding.value = asset.building.id;
    this.onBuildingChange();

    const repFloor = document.getElementById('repFloor');
    repFloor.value = asset.floor.id;
    this.onFloorChange();

    const repRoom = document.getElementById('repRoom');
    repRoom.value = asset.room.number || asset.room.name || '';
    repRoom.disabled = false;

    const repAsset = document.getElementById('repAsset');
    if (repAsset) repAsset.value = `${asset.name} (${asset.asset_id})`;

    const repCategory = document.getElementById('repCategory');
    if (asset.category && repCategory.querySelector(`option[value="${asset.category}"]`)) {
      repCategory.value = asset.category;
    }
  },

  clearQrAsset() {
    this.selectedQrAsset = null;
    document.getElementById('qrAutoPopulatedBanner').style.display = 'none';
    document.getElementById('issueReportForm').reset();
    document.getElementById('imagePreviewBox').style.display = 'none';
    document.getElementById('repFloor').disabled = true;
    document.getElementById('repRoom').disabled = true;
    this.populateBuildingDropdown();
  },

  previewImage(e) {
    const file = e.target.files[0];
    const box = document.getElementById('imagePreviewBox');
    const img = document.getElementById('imagePreviewImg');

    if (file) {
      const reader = new FileReader();
      reader.onload = function (evt) {
        img.src = evt.target.result;
        box.style.display = 'block';
      };
      reader.readAsDataURL(file);
    } else {
      box.style.display = 'none';
    }
  },

  async submitReport(e) {
    e.preventDefault();
    if (!auth.token) return;
    this.showReportError('');

    const submitBtn = document.getElementById('reportSubmitBtn');
    const category = document.getElementById('repCategory').value;
    const severity = document.getElementById('repSeverity').value;
    const description = document.getElementById('repDescription').value;
    const building_id = document.getElementById('repBuilding').value;
    const floor_id = document.getElementById('repFloor').value;
    const room_input = document.getElementById('repRoom').value.trim();
    const asset_input = document.getElementById('repAsset') ? document.getElementById('repAsset').value.trim() : '';
    const imageFile = document.getElementById('repImage').files[0];

    const formData = new FormData();
    formData.append('category', category);
    formData.append('severity', severity);
    formData.append('description', description);
    formData.append('building_id', building_id);
    formData.append('floor_id', floor_id);
    formData.append('room_id', room_input);
    if (asset_input) formData.append('custom_asset', asset_input);
    if (this.selectedQrAsset) formData.append('asset_id', this.selectedQrAsset.id);
    if (imageFile) formData.append('image', imageFile);

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting...';
    }

    try {
      const res = await fetch('/api/issues', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${auth.token}` },
        body: formData
      });
      const data = await res.json();

      if (data.success) {
        app.closeModal('reportIssueModal');

        if (data.duplicateCheck && data.duplicateCheck.isDuplicate) {
          app.showToast(`Report linked to active duplicate issue ${data.duplicateCheck.primaryIssue.issue_code}`, 'warning');
        } else {
          app.showToast(`Issue ${data.issue.issue_code} reported. Priority: ${data.issue.priority}`, 'success');
        }

        app.checkEmergencyAlerts();
        this.loadStudentIssues();
      } else {
        this.showReportError(data.error || 'Failed to submit report.');
      }
    } catch (err) {
      this.showReportError('Network error while submitting issue. Please try again.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Submit Report';
      }
    }
  },

  async loadStudentIssues() {
    if (!auth.token) return;
    const grid = document.getElementById('studentIssueGrid');
    if (grid) {
      grid.innerHTML = '<div class="state-box loading"><p>Loading your reports...</p></div>';
    }

    try {
      const res = await fetch('/api/issues', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();

      if (data.success) {
        this.renderKpis(data.issues);
        this.renderVerificationAlerts(data.issues);
        this.renderIssueGrid(data.issues);
      } else if (grid) {
        grid.innerHTML = `<div class="state-box error"><p>${app.escapeHtml(data.error || 'Could not load your reports.')}</p><button type="button" class="btn btn-outline-sm" onclick="studentDashboard.loadStudentIssues()">Retry</button></div>`;
      }
    } catch (err) {
      if (grid) {
        grid.innerHTML = '<div class="state-box error"><p>Network error loading your reports.</p><button type="button" class="btn btn-outline-sm" onclick="studentDashboard.loadStudentIssues()">Retry</button></div>';
      }
    }
  },

  renderKpis(issues) {
    const total = issues.length;
    const open = issues.filter((i) => ['REPORTED', 'VERIFIED', 'ASSIGNED', 'IN_PROGRESS', 'REOPENED'].includes(i.status)).length;
    const verify = issues.filter((i) => i.status === 'AWAITING_VERIFICATION').length;
    const closed = issues.filter((i) => i.status === 'CLOSED').length;

    const stTotal = document.getElementById('stTotal');
    if (stTotal) stTotal.innerText = total;
    const stOpen = document.getElementById('stOpen');
    if (stOpen) stOpen.innerText = open;
    const stVerify = document.getElementById('stVerify');
    if (stVerify) stVerify.innerText = verify;
    const stClosed = document.getElementById('stClosed');
    if (stClosed) stClosed.innerText = closed;
  },

  renderVerificationAlerts(issues) {
    const verifyIssues = issues.filter((i) => i.status === 'AWAITING_VERIFICATION');
    const container = document.getElementById('studentVerificationAlerts');
    if (!container) return;

    if (verifyIssues.length === 0) {
      container.innerHTML = '';
      return;
    }

    container.innerHTML = verifyIssues.map((i) => `
      <div class="verification-proof-box">
        <div class="verification-alert-row">
          <div>
            <span class="badge badge-high">Verification Required</span>
            <h3>Issue ${app.escapeHtml(i.issue_code)}: Technician Completed Work</h3>
            <p>${app.escapeHtml(i.category)} in ${app.escapeHtml(i.building_code)}, Room ${app.escapeHtml(i.room_number)}</p>
          </div>
          <button type="button" class="btn btn-primary" onclick="app.viewIssueDetail(${i.id})">Review Proof and Verify</button>
        </div>
      </div>
    `).join('');
  },

  handleCardKeydown(event, issueId) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      app.viewIssueDetail(issueId);
    }
  },

  renderIssueGrid(issues) {
    const grid = document.getElementById('studentIssueGrid');
    if (!grid) return;
    if (issues.length === 0) {
      grid.innerHTML = '<div class="empty-state">You have not submitted any issue reports yet. Click "Report New Issue" to submit one.</div>';
      return;
    }

    grid.innerHTML = issues.map((i) => `
      <div class="issue-card clickable ${i.priority === 'CRITICAL' ? 'critical-border' : ''}" role="button" tabindex="0" onclick="app.viewIssueDetail(${i.id})" onkeydown="studentDashboard.handleCardKeydown(event, ${i.id})" aria-label="View issue ${app.escapeHtml(i.issue_code)}">
        <div class="issue-card-header">
          <span class="issue-code">${app.escapeHtml(i.issue_code)}</span>
          <span class="status-badge status-${app.escapeHtml(i.status.toLowerCase())}">${app.escapeHtml(i.status.replace(/_/g, ' '))}</span>
        </div>
        <div class="issue-meta-row">
          <span class="badge badge-${app.escapeHtml(i.priority.toLowerCase())}">${app.escapeHtml(i.priority)}</span>
          <span class="meta-divider">|</span>
          <span>${new Date(i.created_at).toLocaleDateString()}</span>
        </div>
        <p class="issue-desc">${app.escapeHtml(i.description)}</p>
        <div class="location-tag">
          <span>${app.escapeHtml(i.building_code)}</span>
          <span class="meta-divider">|</span>
          <span>Floor ${app.escapeHtml(i.floor_number)}</span>
          <span class="meta-divider">|</span>
          <span>Room ${app.escapeHtml(i.room_number)}${i.asset_code ? ` (${app.escapeHtml(i.asset_code)})` : ''}</span>
        </div>
        <div class="process-dates-box">
          <div class="process-date-row">
            <span>Reported</span>
            <strong>${new Date(i.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</strong>
          </div>
          <div class="process-date-row">
            <span>SLA Deadline</span>
            <strong>${i.sla_deadline ? new Date(i.sla_deadline).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'Monitored'}</strong>
          </div>
          ${i.updated_at ? `
          <div class="process-date-row">
            <span>Last Step</span>
            <strong>${new Date(i.updated_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}</strong>
          </div>
          ` : ''}
        </div>
      </div>
    `).join('');
  },

  openReopenModal(issueId) {
    const idInput = document.getElementById('reopenIssueId');
    const reasonInput = document.getElementById('reopenReasonInput');
    const errEl = document.getElementById('reopenFormError');
    if (idInput) idInput.value = String(issueId);
    if (reasonInput) reasonInput.value = '';
    if (errEl) {
      errEl.textContent = '';
      errEl.style.display = 'none';
    }
    app.closeModal('issueDetailModal');
    app.openModal('reopenIssueModal');
  },

  async submitReopenReason(e) {
    e.preventDefault();
    const issueId = parseInt(document.getElementById('reopenIssueId').value, 10);
    const reason = document.getElementById('reopenReasonInput').value.trim();
    const errEl = document.getElementById('reopenFormError');
    const submitBtn = document.getElementById('reopenSubmitBtn');

    if (reason.length < 3) {
      if (errEl) {
        errEl.textContent = 'Please provide at least 3 characters explaining why the issue is incomplete.';
        errEl.style.display = 'block';
      }
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Reopening...';
    }

    try {
      await this.verifyResolution(issueId, false, reason, errEl);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Reopen Issue';
      }
    }
  },

  async verifyResolution(issueId, confirmed, reopenReason = '', errorEl = null) {
    try {
      const res = await fetch(`/api/issues/${issueId}/verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`
        },
        body: JSON.stringify({ confirmed, reopen_reason: reopenReason })
      });
      const data = await res.json();

      if (data.success) {
        app.closeModal('issueDetailModal');
        app.closeModal('reopenIssueModal');
        app.showToast(data.message, confirmed ? 'success' : 'warning');
        app.checkEmergencyAlerts();
        this.loadStudentIssues();
      } else if (errorEl) {
        errorEl.textContent = data.error || 'Verification failed.';
        errorEl.style.display = 'block';
      } else {
        app.showToast(data.error || 'Verification failed', 'error');
      }
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = 'Network error recording verification choice.';
        errorEl.style.display = 'block';
      } else {
        app.showToast('Error recording verification choice', 'error');
      }
    }
  }
};
