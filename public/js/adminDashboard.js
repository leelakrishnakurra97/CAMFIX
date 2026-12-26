/**
 * CAMFIX Administrator Dashboard Controller
 * SLA Rules Manager, QR Asset Hub, and User/Team Management
 */

const adminDashboard = {
  charts: {},
  activeTab: 'qr-manager',

  async render(container) {
    container.innerHTML = `
      <div class="auth-tabs" id="adminSubTabs">
        <button type="button" class="auth-tab ${this.activeTab === 'qr-manager' ? 'active' : ''}" data-tab="qr-manager" onclick="adminDashboard.switchTab('qr-manager')">Asset and QR Manager</button>
        <button type="button" class="auth-tab ${this.activeTab === 'sla-manager' ? 'active' : ''}" data-tab="sla-manager" onclick="adminDashboard.switchTab('sla-manager')">SLA Rules Config</button>
        <button type="button" class="auth-tab ${this.activeTab === 'user-manager' ? 'active' : ''}" data-tab="user-manager" onclick="adminDashboard.switchTab('user-manager')">Users and Teams</button>
        <button type="button" class="auth-tab ${this.activeTab === 'campus-map' ? 'active' : ''}" data-tab="campus-map" onclick="adminDashboard.switchTab('campus-map')">Campus Distribution Map</button>
      </div>

      <div id="adminTabContent"></div>
    `;

    this.switchTab(this.activeTab);
  },

  async switchTab(tabName) {
    this.activeTab = tabName;

    document.querySelectorAll('#adminSubTabs .auth-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabName);
    });

    const content = document.getElementById('adminTabContent');
    if (!content) return;

    if (tabName === 'campus-map') {
      campusMap.render(content);
    } else if (tabName === 'qr-manager') {
      this.renderQrManager(content);
    } else if (tabName === 'sla-manager') {
      this.renderSlaManager(content);
    } else if (tabName === 'user-manager') {
      this.renderUserManager(content);
    }
  },

  async renderQrManager(container) {
    container.innerHTML = `
      <div class="glass-panel">
        <div class="panel-header">
          <h2 class="panel-title">Asset and QR Code Management</h2>
          <button type="button" class="btn btn-primary btn-sm" onclick="adminDashboard.openCreateAssetModal()">Create New Asset and QR</button>
        </div>

        <div class="issue-grid" id="adminAssetGrid">
          <div class="empty-state">Loading campus assets...</div>
        </div>
      </div>
    `;

    try {
      const res = await fetch('/api/assets');
      const data = await res.json();
      const grid = document.getElementById('adminAssetGrid');
      if (!grid) return;

      if (data.success && data.assets.length > 0) {
        grid.innerHTML = data.assets.map((a) => `
          <div class="issue-card">
            <div class="issue-card-header">
              <strong class="issue-code">${app.escapeHtml(a.asset_id)}</strong>
              <span class="badge ${a.is_active ? 'badge-success' : 'badge-critical'}">${a.is_active ? 'Active' : 'Disabled'}</span>
            </div>
            <p style="font-size:0.9rem; color:var(--text-main);"><strong>${app.escapeHtml(a.name)}</strong> (${app.escapeHtml(a.category)})</p>
            <div class="location-tag">
              <span>${app.escapeHtml(a.building_code)}</span>
              <span class="meta-divider">|</span>
              <span>${app.escapeHtml(a.floor_name)}</span>
              <span class="meta-divider">|</span>
              <span>Room ${app.escapeHtml(a.room_number)}</span>
            </div>
            <div class="issue-card-action-row">
              <a href="/uploads/qrcodes/${encodeURIComponent(a.asset_id)}.png" download="${app.escapeHtml(a.asset_id)}.png" class="btn btn-outline-sm">Download QR</a>
              <button type="button" class="btn btn-outline-sm" onclick="window.open('/uploads/qrcodes/${encodeURIComponent(a.asset_id)}.png', '_blank')">Print</button>
              <button type="button" class="btn btn-outline-sm" onclick="adminDashboard.toggleAssetStatus(${a.id}, ${!a.is_active})">${a.is_active ? 'Disable' : 'Enable'}</button>
            </div>
          </div>
        `).join('');
      } else {
        grid.innerHTML = '<div class="empty-state">No campus assets registered yet.</div>';
      }
    } catch (err) {
      console.error('Failed to load assets:', err);
    }
  },

  async toggleAssetStatus(id, isActive) {
    try {
      const res = await fetch(`/api/assets/${id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${auth.token}` },
        body: JSON.stringify({ is_active: isActive })
      });
      const data = await res.json();
      if (data.success) {
        app.showToast(data.message, 'success');
        this.renderQrManager(document.getElementById('adminTabContent'));
      } else {
        app.showToast(data.error || 'Failed to update asset status', 'error');
      }
    } catch (err) {
      app.showToast('Failed to update asset status', 'error');
    }
  },

  async openCreateAssetModal() {
    const form = document.getElementById('createAssetForm');
    if (form) form.reset();

    const roomSelect = document.getElementById('newAssetRoom');
    if (roomSelect) {
      roomSelect.innerHTML = '<option value="">Loading rooms...</option>';
      try {
        const res = await fetch('/api/buildings');
        const data = await res.json();
        if (data.success && data.buildings) {
          const options = [];
          data.buildings.forEach((b) => {
            (b.floors || []).forEach((f) => {
              (f.rooms || []).forEach((r) => {
                options.push(`<option value="${r.id}">${app.escapeHtml(b.code)} | ${app.escapeHtml(f.name)} | Room ${app.escapeHtml(r.room_number)}</option>`);
              });
            });
          });
          roomSelect.innerHTML = options.length > 0
            ? '<option value="">Select Room</option>' + options.join('')
            : '<option value="1">Default Room (ID 1)</option>';
        }
      } catch (err) {
        roomSelect.innerHTML = '<option value="1">Default Room (ID 1)</option>';
      }
    }

    app.openModal('createAssetModal');
  },

  async handleCreateAssetSubmit(e) {
    e.preventDefault();
    const asset_id = document.getElementById('newAssetId').value.trim();
    const name = document.getElementById('newAssetName').value.trim();
    const category = document.getElementById('newAssetCategory').value;
    const room_id = parseInt(document.getElementById('newAssetRoom').value, 10);

    if (!asset_id || !name || !category || !room_id) {
      app.showToast('All fields are required', 'warning');
      return;
    }

    await this.createAsset(asset_id, name, category, room_id);
  },

  async createAsset(asset_id, name, category, room_id) {
    try {
      const res = await fetch('/api/assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${auth.token}` },
        body: JSON.stringify({ asset_id, name, category, room_id })
      });
      const data = await res.json();
      if (data.success) {
        app.closeModal('createAssetModal');
        app.showToast(`Asset ${asset_id} created with QR code`, 'success');
        this.renderQrManager(document.getElementById('adminTabContent'));
      } else {
        app.showToast(data.error || 'Failed to create asset', 'error');
      }
    } catch (err) {
      app.showToast('Network error creating asset', 'error');
    }
  },

  async renderSlaManager(container) {
    container.innerHTML = `
      <div class="glass-panel">
        <div class="panel-header">
          <h2 class="panel-title">SLA Configuration and Target Rules</h2>
        </div>
        <div id="slaRulesTable">
          <div class="empty-state">Loading SLA rules...</div>
        </div>
      </div>
    `;

    try {
      const res = await fetch('/api/sla/rules', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();
      const table = document.getElementById('slaRulesTable');
      if (!table) return;

      if (data.success && data.rules) {
        table.innerHTML = `
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Severity</th>
                  <th>Resolution SLA Target</th>
                  <th>Early Warning Threshold</th>
                </tr>
              </thead>
              <tbody>
                ${data.rules.map((r) => `
                  <tr>
                    <td><strong>${app.escapeHtml(r.category)}</strong></td>
                    <td><span class="badge badge-${app.escapeHtml(r.severity.toLowerCase())}">${app.escapeHtml(r.severity)}</span></td>
                    <td><strong>${r.resolution_hours} Hours</strong></td>
                    <td style="color:var(--text-sub);">${r.warning_hours} Hours</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else {
        table.innerHTML = `<div class="empty-state" style="color:var(--accent-crimson);">Failed to load SLA rules.</div>`;
      }
    } catch (err) {
      console.error('Failed to load SLA rules:', err);
    }
  },

  async renderUserManager(container) {
    container.innerHTML = `
      <div class="glass-panel">
        <div class="panel-header">
          <h2 class="panel-title">Users and Maintenance Teams Roster</h2>
        </div>
        <div id="usersTable">
          <div class="empty-state">Loading users and teams...</div>
        </div>
      </div>
    `;

    try {
      const res = await fetch('/api/users', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();
      const table = document.getElementById('usersTable');
      if (!table) return;

      if (data.success && data.users) {
        table.innerHTML = `
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>System Role</th>
                  <th>Assigned Team</th>
                </tr>
              </thead>
              <tbody>
                ${data.users.map((u) => `
                  <tr>
                    <td><strong>${app.escapeHtml(u.name)}</strong></td>
                    <td style="color:var(--text-muted);">${app.escapeHtml(u.email)}</td>
                    <td><span class="badge ${u.role === 'ADMIN' ? 'badge-critical' : u.role === 'MAINTENANCE' ? 'badge-primary' : 'badge-low'}">${app.escapeHtml(u.role)}</span></td>
                    <td>${app.escapeHtml(u.team_name || 'Unassigned')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      } else {
        table.innerHTML = `<div class="empty-state" style="color:var(--accent-crimson);">${app.escapeHtml(data.error || 'Failed to load users roster')}</div>`;
      }
    } catch (err) {
      console.error('Failed to load users:', err);
      const table = document.getElementById('usersTable');
      if (table) table.innerHTML = `<div class="empty-state" style="color:var(--accent-crimson);">Network error loading users roster.</div>`;
    }
  }
};
