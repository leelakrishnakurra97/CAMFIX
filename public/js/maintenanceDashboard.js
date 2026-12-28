/**
 * CAMFIX Maintenance Staff Dashboard Controller
 * Technician workload management, status updates, SLA countdown, and resolution proof upload
 */

const maintenanceDashboard = {
  currentIssues: [],
  activeTab: 'workload',

  async render(container) {
    const user = auth.user || { name: 'IT Tech Lead', role: 'MAINTENANCE' };

    container.innerHTML = `
      <div class="dashboard-header">
        <div class="dash-title">
          <h1>IT Tech and Maintenance Control Desk</h1>
          <p>Lead: <strong>${app.escapeHtml(user.name)}</strong> | Dispatch Center: <strong>Central Campus Control</strong></p>
        </div>
        <div class="dash-actions">
          <button type="button" class="btn btn-outline" onclick="maintenanceDashboard.refreshActiveTab()">Refresh Queue</button>
        </div>
      </div>

      <div class="auth-tabs" id="maintSubTabs" role="tablist">
        <button type="button" class="auth-tab ${this.activeTab === 'workload' ? 'active' : ''}" id="maintTabWorkload" role="tab" aria-selected="${this.activeTab === 'workload'}" onclick="maintenanceDashboard.switchTab('workload')">Workload and Dispatch Queue</button>
        <button type="button" class="auth-tab ${this.activeTab === 'campus-map' ? 'active' : ''}" id="maintTabMap" role="tab" aria-selected="${this.activeTab === 'campus-map'}" onclick="maintenanceDashboard.switchTab('campus-map')">Campus Distribution Map</button>
        <button type="button" class="auth-tab ${this.activeTab === 'analytics' ? 'active' : ''}" id="maintTabAnalytics" role="tab" aria-selected="${this.activeTab === 'analytics'}" onclick="maintenanceDashboard.switchTab('analytics')">Facility and SLA Controls</button>
      </div>

      <div id="maintTabContent"></div>
    `;

    await this.switchTab(this.activeTab);
  },

  refreshActiveTab() {
    if (this.activeTab === 'workload') {
      this.loadIssues();
    } else if (this.activeTab === 'campus-map') {
      campusMap.loadMap();
    } else {
      adminDashboard.switchTab(adminDashboard.activeTab);
    }
  },

  async switchTab(tabName) {
    this.activeTab = tabName;
    const content = document.getElementById('maintTabContent');
    if (!content) return;

    document.querySelectorAll('#maintSubTabs .auth-tab').forEach((btn) => {
      btn.classList.remove('active');
      btn.setAttribute('aria-selected', 'false');
    });
    const activeBtn = tabName === 'workload'
      ? document.getElementById('maintTabWorkload')
      : tabName === 'campus-map'
        ? document.getElementById('maintTabMap')
        : document.getElementById('maintTabAnalytics');
    if (activeBtn) {
      activeBtn.classList.add('active');
      activeBtn.setAttribute('aria-selected', 'true');
    }

    if (tabName === 'workload') {
      content.innerHTML = `
        <div class="stats-grid">
          <div class="stat-card total-card">
            <div class="stat-info"><span class="stat-value" id="techAssigned">0</span><span class="stat-label">Active Workload</span></div>
          </div>
          <div class="stat-card critical-card">
            <div class="stat-info"><span class="stat-value" id="techCritical">0</span><span class="stat-label">Critical Priority</span></div>
          </div>
          <div class="stat-card open-card">
            <div class="stat-info"><span class="stat-value" id="techDueSoon">0</span><span class="stat-label">Due Soon (Under 2h)</span></div>
          </div>
          <div class="stat-card breached-card">
            <div class="stat-info"><span class="stat-value" id="techBreached">0</span><span class="stat-label">SLA Breached</span></div>
          </div>
        </div>

        <div class="filter-bar">
          <div class="filter-group">
            <label for="maintFilterStatus">Status</label>
            <select id="maintFilterStatus" onchange="maintenanceDashboard.applyFilters()">
              <option value="">All Statuses</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="REOPENED">Reopened</option>
              <option value="AWAITING_VERIFICATION">Awaiting Verification</option>
              <option value="CLOSED">Closed</option>
            </select>
          </div>

          <div class="filter-group">
            <label for="maintFilterPriority">Priority</label>
            <select id="maintFilterPriority" onchange="maintenanceDashboard.applyFilters()">
              <option value="">All Priorities</option>
              <option value="CRITICAL">Critical Only</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div class="filter-group">
            <label for="maintFilterSla">SLA Status</label>
            <select id="maintFilterSla" onchange="maintenanceDashboard.applyFilters()">
              <option value="">All SLA States</option>
              <option value="BREACHED">Breached</option>
              <option value="APPROACHING DEADLINE">Approaching Deadline</option>
              <option value="ON TRACK">On Track</option>
            </select>
          </div>

          <div class="filter-group" style="flex:2;">
            <label for="maintFilterSearch">Search</label>
            <input type="text" id="maintFilterSearch" placeholder="Search by issue code, description, or room" oninput="maintenanceDashboard.applyFilters()">
          </div>
        </div>

        <div class="glass-panel">
          <div class="panel-header">
            <h2 class="panel-title">Central Campus Dispatch Queue</h2>
          </div>

          <div class="issue-grid" id="maintIssueGrid">
            <div class="state-box loading"><p>Loading workload queue...</p></div>
          </div>
        </div>
      `;

      await this.loadIssues();
    } else if (tabName === 'campus-map') {
      await campusMap.render(content);
    } else if (tabName === 'analytics') {
      await adminDashboard.render(content);
    }
  },

  async loadIssues() {
    if (!auth.token) return;
    const grid = document.getElementById('maintIssueGrid');
    if (grid) {
      grid.innerHTML = '<div class="state-box loading"><p>Loading workload queue...</p></div>';
    }

    try {
      const res = await fetch('/api/issues', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();

      if (data.success) {
        this.currentIssues = data.issues;
        this.renderKpis(data.issues);
        this.applyFilters();
      } else if (grid) {
        grid.innerHTML = `<div class="state-box error"><p>${app.escapeHtml(data.error || 'Failed to load dispatch queue.')}</p><button type="button" class="btn btn-outline-sm" onclick="maintenanceDashboard.loadIssues()">Retry</button></div>`;
      }
    } catch (err) {
      if (grid) {
        grid.innerHTML = '<div class="state-box error"><p>Network error loading dispatch queue.</p><button type="button" class="btn btn-outline-sm" onclick="maintenanceDashboard.loadIssues()">Retry</button></div>';
      }
    }
  },

  renderKpis(issues) {
    const assigned = issues.filter((i) => i.status !== 'CLOSED').length;
    const critical = issues.filter((i) => i.priority === 'CRITICAL' && i.status !== 'CLOSED').length;
    const dueSoon = issues.filter((i) => i.sla_status === 'APPROACHING DEADLINE' && i.status !== 'CLOSED').length;
    const breached = issues.filter((i) => i.sla_status === 'BREACHED' && i.status !== 'CLOSED').length;

    const assignedEl = document.getElementById('techAssigned');
    if (assignedEl) assignedEl.innerText = assigned;
    const criticalEl = document.getElementById('techCritical');
    if (criticalEl) criticalEl.innerText = critical;
    const dueSoonEl = document.getElementById('techDueSoon');
    if (dueSoonEl) dueSoonEl.innerText = dueSoon;
    const breachedEl = document.getElementById('techBreached');
    if (breachedEl) breachedEl.innerText = breached;
  },

  applyFilters() {
    const statusEl = document.getElementById('maintFilterStatus');
    const priorityEl = document.getElementById('maintFilterPriority');
    const slaEl = document.getElementById('maintFilterSla');
    const searchEl = document.getElementById('maintFilterSearch');
    if (!statusEl || !priorityEl || !slaEl || !searchEl) return;

    const status = statusEl.value;
    const priority = priorityEl.value;
    const sla = slaEl.value;
    const search = searchEl.value.toLowerCase().trim();

    let filtered = this.currentIssues;

    if (status) filtered = filtered.filter((i) => i.status === status);
    if (priority) filtered = filtered.filter((i) => i.priority === priority);
    if (sla) filtered = filtered.filter((i) => i.sla_status === sla);
    if (search) {
      filtered = filtered.filter((i) =>
        (i.issue_code || '').toLowerCase().includes(search) ||
        (i.description || '').toLowerCase().includes(search) ||
        (i.building_code || '').toLowerCase().includes(search) ||
        String(i.room_number || '').toLowerCase().includes(search)
      );
    }

    this.renderGrid(filtered);
  },

  renderGrid(issues) {
    const grid = document.getElementById('maintIssueGrid');
    if (!grid) return;

    if (issues.length === 0) {
      grid.innerHTML = '<div class="empty-state">No matching maintenance tasks in queue.</div>';
      return;
    }

    grid.innerHTML = issues.map((i) => {
      let slaClass = 'sla-on-track';
      if (i.sla_status === 'BREACHED') slaClass = 'sla-breached';
      else if (i.sla_status === 'APPROACHING DEADLINE') slaClass = 'sla-approaching';

      return `
        <div class="issue-card ${i.priority === 'CRITICAL' ? 'critical-border' : ''}">
          <div class="issue-card-header">
            <span class="issue-code">${app.escapeHtml(i.issue_code)}</span>
            <span class="status-badge status-${app.escapeHtml(i.status.toLowerCase())}">${app.escapeHtml(i.status.replace(/_/g, ' '))}</span>
          </div>

          <div class="issue-meta-row">
            <span class="badge badge-${app.escapeHtml(i.priority.toLowerCase())}">${app.escapeHtml(i.priority)}</span>
            <span class="sla-tag ${slaClass}">${app.escapeHtml(i.sla_time_remaining || 'SLA Monitored')}</span>
          </div>

          <p class="issue-desc"><strong>[${app.escapeHtml(i.category)}]</strong> ${app.escapeHtml(i.description)}</p>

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

          ${i.reopen_count > 0 ? `
            <div class="reopen-notice">
              Reopened by student (${i.reopen_count}x). Reason: ${app.escapeHtml(i.reopen_reason || 'N/A')}
            </div>
          ` : ''}

          <div class="issue-card-actions">
            <div class="issue-card-action-row">
              <button type="button" class="btn btn-outline-sm" onclick="app.viewIssueDetail(${i.id})">Details and Proof</button>
              <button type="button" class="btn btn-secondary-info btn-sm" onclick="app.openShareModal(${i.id})">Share Slip</button>
            </div>
            <div>
              ${this.renderActionButtons(i)}
            </div>
          </div>
        </div>
      `;
    }).join('');
  },

  renderActionButtons(issue) {
    if (issue.status === 'ASSIGNED' || issue.status === 'REPORTED' || issue.status === 'VERIFIED') {
      return `<button type="button" class="btn btn-primary btn-sm btn-block" onclick="maintenanceDashboard.updateStatus(${issue.id}, 'IN_PROGRESS')">Accept and Start Work</button>`;
    } else if (issue.status === 'IN_PROGRESS' || issue.status === 'REOPENED') {
      return `<button type="button" class="btn btn-success btn-sm btn-block" onclick="maintenanceDashboard.openResolutionModal(${issue.id})">Upload Fix Proof and Resolve</button>`;
    } else {
      return `
        <div class="status-summary-bar">
          <span>Current Status</span>
          <span class="status-badge status-${app.escapeHtml(issue.status.toLowerCase())}">${app.escapeHtml(issue.status.replace(/_/g, ' '))}</span>
        </div>
      `;
    }
  },

  async updateStatus(issueId, newStatus, notes = '') {
    try {
      const res = await fetch(`/api/issues/${issueId}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${auth.token}`
        },
        body: JSON.stringify({ status: newStatus, notes })
      });
      const data = await res.json();

      if (data.success) {
        app.showToast(`Task updated to ${newStatus.replace(/_/g, ' ')}`, 'success');
        this.loadIssues();
      } else {
        app.showToast(data.error || 'Failed to update status', 'error');
      }
    } catch (err) {
      app.showToast('Network error updating task', 'error');
    }
  },

  openResolutionModal(issueId) {
    app.viewIssueDetail(issueId);
  }
};
