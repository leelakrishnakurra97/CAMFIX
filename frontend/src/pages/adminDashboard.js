/**
 * CAMFIX Administrator Dashboard Controller
 * SLA Rules Manager, QR Asset Hub, and User/Team Management
 */

const adminDashboard = {
  activeTab: 'qr-manager',

  async render(container) {
    container.innerHTML = `
      <div class="auth-tabs" id="adminSubTabs" role="tablist">
        <button type="button" class="auth-tab ${this.activeTab === 'qr-manager' ? 'active' : ''}" role="tab" aria-selected="${this.activeTab === 'qr-manager'}" data-tab="qr-manager" onclick="adminDashboard.switchTab('qr-manager')">Asset and QR Manager</button>
        <button type="button" class="auth-tab ${this.activeTab === 'sla-manager' ? 'active' : ''}" role="tab" aria-selected="${this.activeTab === 'sla-manager'}" data-tab="sla-manager" onclick="adminDashboard.switchTab('sla-manager')">SLA Rules Config</button>
        <button type="button" class="auth-tab ${this.activeTab === 'user-manager' ? 'active' : ''}" role="tab" aria-selected="${this.activeTab === 'user-manager'}" data-tab="user-manager" onclick="adminDashboard.switchTab('user-manager')">Users and Teams</button>
        <button type="button" class="auth-tab ${this.activeTab === 'campus-map' ? 'active' : ''}" role="tab" aria-selected="${this.activeTab === 'campus-map'}" data-tab="campus-map" onclick="adminDashboard.switchTab('campus-map')">Campus Distribution Map</button>
      </div>

      <div id="adminTabContent"></div>
    `;

    this.switchTab(this.activeTab);
  },

  async switchTab(tabName) {
    this.activeTab = tabName;

    document.querySelectorAll('#adminSubTabs .auth-tab').forEach((btn) => {
      const isSelected = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('active', isSelected);
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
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
    const isAdmin = auth.user && auth.user.role === 'ADMIN';
    container.innerHTML = `
      <div class="glass-panel">
        <div class="panel-header">
          <h2 class="panel-title">Asset and QR Code Management</h2>
          ${isAdmin ? '<button type="button" class="btn btn-primary btn-sm" onclick="adminDashboard.openCreateAssetModal()">Create New Asset and QR</button>' : ''}
        </div>

        <div class="issue-grid" id="adminAssetGrid">
          <div class="state-box loading"><p>Loading campus assets...</p></div>
        </div>
      </div>
    `;

    try {
      const { data } = await api.request('/api/assets');
      const grid = document.getElementById('adminAssetGrid');
      if (!grid) return;

      if (!data.success) {
        grid.innerHTML = `<div class="state-box error"><p>${app.escapeHtml(data.error || 'Failed to load campus assets.')}</p><button type="button" class="btn btn-outline-sm" onclick="adminDashboard.renderQrManager(document.getElementById('adminTabContent'))">Retry</button></div>`;
        return;
      }

      if (data.assets.length > 0) {
        grid.innerHTML = data.assets
          .map(
            (a) => `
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
              <button type="button" class="btn btn-outline-sm" onclick="adminDashboard.downloadQr('${app.escapeHtml(a.asset_id)}')">Download QR</button>
              <button type="button" class="btn btn-outline-sm" onclick="adminDashboard.printQr('${app.escapeHtml(a.asset_id)}')">Print</button>
              ${isAdmin ? `<button type="button" class="btn btn-outline-sm" onclick="adminDashboard.toggleAssetStatus(${a.id}, ${!a.is_active})">${a.is_active ? 'Disable' : 'Enable'}</button>` : ''}
            </div>
          </div>
        `
          )
          .join('');
      } else {
        grid.innerHTML = '<div class="empty-state">No campus assets registered yet.</div>';
      }
    } catch {
      const grid = document.getElementById('adminAssetGrid');
      if (grid) {
        grid.innerHTML = `<div class="state-box error"><p>Network error loading campus assets.</p><button type="button" class="btn btn-outline-sm" onclick="adminDashboard.renderQrManager(document.getElementById('adminTabContent'))">Retry</button></div>`;
      }
    }
  },

  async fetchQrBlob(assetId) {
    const res = await fetch(`/api/assets/${encodeURIComponent(assetId)}/qr.png`, {
      headers: { Authorization: `Bearer ${auth.token}` }
    });
    if (!res.ok) {
      throw new Error('Could not generate QR image.');
    }
    return res.blob();
  },

  async downloadQr(assetId) {
    try {
      const blob = await this.fetchQrBlob(assetId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${assetId}.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      app.showToast('Failed to download QR image', 'error');
    }
  },

  async printQr(assetId) {
    try {
      const blob = await this.fetchQrBlob(assetId);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 15000);
    } catch {
      app.showToast('Failed to open QR image', 'error');
    }
  },

  async toggleAssetStatus(id, isActive) {
    try {
      const { data } = await api.request(`/api/assets/${id}/status`, {
        method: 'PATCH',
        body: { is_active: isActive }
      });
      if (data.success) {
        app.showToast(data.message, 'success');
        this.renderQrManager(document.getElementById('adminTabContent'));
      } else {
        app.showToast(data.error || 'Failed to update asset status', 'error');
      }
    } catch {
      app.showToast('Network error updating asset status', 'error');
    }
  },

  showCreateAssetError(message) {
    const el = document.getElementById('createAssetError');
    if (!el) return;
    if (!message) {
      el.textContent = '';
      el.style.display = 'none';
      return;
    }
    el.textContent = message;
    el.style.display = 'block';
  },

  async openCreateAssetModal() {
    const form = document.getElementById('createAssetForm');
    if (form) form.reset();
    this.showCreateAssetError('');

    const roomSelect = document.getElementById('newAssetRoom');
    if (roomSelect) {
      roomSelect.innerHTML = '<option value="">Loading rooms...</option>';
      try {
        const { data } = await api.request('/api/buildings');
        if (data.success && data.buildings) {
          const options = [];
          data.buildings.forEach((b) => {
            (b.floors || []).forEach((f) => {
              (f.rooms || []).forEach((r) => {
                options.push(
                  `<option value="${r.id}">${app.escapeHtml(b.code)} | ${app.escapeHtml(f.name)} | Room ${app.escapeHtml(r.room_number)}</option>`
                );
              });
            });
          });
          roomSelect.innerHTML =
            options.length > 0
              ? '<option value="">Select Room</option>' + options.join('')
              : '<option value="">No rooms available</option>';
        } else {
          roomSelect.innerHTML = '<option value="">Failed to load rooms</option>';
        }
      } catch {
        roomSelect.innerHTML = '<option value="">Failed to load rooms</option>';
      }
    }

    app.openModal('createAssetModal');
  },

  async handleCreateAssetSubmit(e) {
    e.preventDefault();
    this.showCreateAssetError('');
    const asset_id = document.getElementById('newAssetId').value.trim();
    const name = document.getElementById('newAssetName').value.trim();
    const category = document.getElementById('newAssetCategory').value;
    const room_id = parseInt(document.getElementById('newAssetRoom').value, 10);

    if (!asset_id || !name || !category || !room_id) {
      this.showCreateAssetError('All fields are required.');
      return;
    }

    await this.createAsset(asset_id, name, category, room_id);
  },

  async createAsset(asset_id, name, category, room_id) {
    const submitBtn = document.getElementById('createAssetSubmitBtn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating...';
    }
    try {
      const { data } = await api.request('/api/assets', {
        method: 'POST',
        body: { asset_id, name, category, room_id }
      });
      if (data.success) {
        app.closeModal('createAssetModal');
        app.showToast(`Asset ${asset_id} created with QR code`, 'success');
        this.renderQrManager(document.getElementById('adminTabContent'));
      } else {
        this.showCreateAssetError(data.error || 'Failed to create asset.');
      }
    } catch {
      this.showCreateAssetError('Network error creating asset.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Asset and QR';
      }
    }
  },

  async renderSlaManager(container) {
    container.innerHTML = `
      <div class="glass-panel">
        <div class="panel-header">
          <h2 class="panel-title">SLA Configuration and Target Rules</h2>
        </div>
        <div id="slaRulesTable">
          <div class="state-box loading"><p>Loading SLA rules...</p></div>
        </div>
      </div>
    `;

    try {
      const { data } = await api.request('/api/sla/rules');
      const table = document.getElementById('slaRulesTable');
      if (!table) return;

      if (data.success && data.rules) {
        if (data.rules.length === 0) {
          table.innerHTML = '<div class="empty-state">No SLA rules configured.</div>';
          return;
        }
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
                ${data.rules
                  .map(
                    (r) => `
                  <tr>
                    <td><strong>${app.escapeHtml(r.category)}</strong></td>
                    <td><span class="badge badge-${app.escapeHtml(r.severity.toLowerCase())}">${app.escapeHtml(r.severity)}</span></td>
                    <td><strong>${r.resolution_hours} Hours</strong></td>
                    <td style="color:var(--text-sub);">${r.warning_hours} Hours</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
      } else {
        table.innerHTML = `<div class="state-box error"><p>${app.escapeHtml(data.error || 'Failed to load SLA rules.')}</p><button type="button" class="btn btn-outline-sm" onclick="adminDashboard.renderSlaManager(document.getElementById('adminTabContent'))">Retry</button></div>`;
      }
    } catch {
      const table = document.getElementById('slaRulesTable');
      if (table) {
        table.innerHTML = `<div class="state-box error"><p>Network error loading SLA rules.</p><button type="button" class="btn btn-outline-sm" onclick="adminDashboard.renderSlaManager(document.getElementById('adminTabContent'))">Retry</button></div>`;
      }
    }
  },

  async renderUserManager(container) {
    container.innerHTML = `
      <div class="glass-panel">
        <div class="panel-header">
          <h2 class="panel-title">Users and Maintenance Teams Roster</h2>
        </div>
        <div id="usersTable">
          <div class="state-box loading"><p>Loading users and teams...</p></div>
        </div>
      </div>
    `;

    try {
      const { data } = await api.request('/api/users');
      const table = document.getElementById('usersTable');
      if (!table) return;

      if (data.success && data.users) {
        if (data.users.length === 0) {
          table.innerHTML = '<div class="empty-state">No users found.</div>';
          return;
        }
        const showEmail = data.users.some((u) => u.email !== undefined);
        table.innerHTML = `
          <div class="table-wrapper">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  ${showEmail ? '<th>Email</th>' : ''}
                  <th>System Role</th>
                  <th>Assigned Team</th>
                </tr>
              </thead>
              <tbody>
                ${data.users
                  .map(
                    (u) => `
                  <tr>
                    <td><strong>${app.escapeHtml(u.name)}</strong></td>
                    ${showEmail ? `<td style="color:var(--text-muted);">${app.escapeHtml(u.email)}</td>` : ''}
                    <td><span class="badge ${u.role === 'ADMIN' ? 'badge-critical' : u.role === 'MAINTENANCE' ? 'badge-primary' : 'badge-low'}">${app.escapeHtml(u.role)}</span></td>
                    <td>${app.escapeHtml(u.team_name || 'Unassigned')}</td>
                  </tr>
                `
                  )
                  .join('')}
              </tbody>
            </table>
          </div>
        `;
      } else {
        table.innerHTML = `<div class="state-box error"><p>${app.escapeHtml(data.error || 'Failed to load users roster.')}</p><button type="button" class="btn btn-outline-sm" onclick="adminDashboard.renderUserManager(document.getElementById('adminTabContent'))">Retry</button></div>`;
      }
    } catch {
      const table = document.getElementById('usersTable');
      if (table) {
        table.innerHTML = `<div class="state-box error"><p>Network error loading users roster.</p><button type="button" class="btn btn-outline-sm" onclick="adminDashboard.renderUserManager(document.getElementById('adminTabContent'))">Retry</button></div>`;
      }
    }
  }
};
