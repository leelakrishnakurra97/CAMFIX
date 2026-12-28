const app = {
  currentView: 'dashboard',
  currentShareText: '',
  demoMode: false,
  lastFocusedElement: null,

  async init() {
    auth.init();
    this.bindGlobalEvents();
    this.updateUserUI();
    this.navigate(auth.user ? 'dashboard' : 'home');
    await this.loadAppConfig();
    this.startNotificationPolling();
    if (auth.token) {
      this.checkEmergencyAlerts();
    }
  },

  async loadAppConfig() {
    try {
      const res = await fetch('/api/config');
      const data = await res.json();
      if (data.success && data.demoMode) {
        this.demoMode = true;
        const banner = document.getElementById('demoModeBanner');
        const creds = document.getElementById('demoCredentialsBox');
        const footer = document.getElementById('footerStatusText');
        if (banner) banner.style.display = 'block';
        if (creds) creds.style.display = 'block';
        if (footer) footer.textContent = 'Demo environment - Do not enter real information.';
      }
    } catch (err) {
      // Non-blocking config lookup
    }
  },

  bindGlobalEvents() {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const openModals = Array.from(document.querySelectorAll('.modal-overlay.show'));
        if (openModals.length > 0) {
          const topModal = openModals[openModals.length - 1];
          if (topModal.id === 'qrScannerModal' && typeof qrScanner !== 'undefined') {
            qrScanner.stopCamera();
          }
          this.closeModal(topModal.id);
        }
        const dropdown = document.getElementById('notificationDropdown');
        const bellBtn = document.getElementById('bellToggleBtn');
        if (dropdown && dropdown.classList.contains('show')) {
          dropdown.classList.remove('show');
          if (bellBtn) bellBtn.setAttribute('aria-expanded', 'false');
        }
      }
    });

    document.addEventListener('click', (e) => {
      if (e.target.classList && e.target.classList.contains('modal-overlay')) {
        if (e.target.id === 'qrScannerModal' && typeof qrScanner !== 'undefined') {
          qrScanner.stopCamera();
        }
        this.closeModal(e.target.id);
      }

      const wrap = document.getElementById('notificationWrap');
      const dropdown = document.getElementById('notificationDropdown');
      const bellBtn = document.getElementById('bellToggleBtn');
      if (wrap && dropdown && dropdown.classList.contains('show') && !wrap.contains(e.target)) {
        dropdown.classList.remove('show');
        if (bellBtn) bellBtn.setAttribute('aria-expanded', 'false');
      }
    });
  },

  isSafeHref(url) {
    if (!url || typeof url !== 'string') return false;
    if (/^\/uploads\/[A-Za-z0-9._-]+$/.test(url)) return true;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:';
    } catch {
      return false;
    }
  },

  updateUserUI() {
    const user = auth.user;
    const navUserName = document.getElementById('navUserName');
    const navUserRole = document.getElementById('navUserRole');
    const authBtn = document.getElementById('authBtn');
    const mainNav = document.getElementById('mainNav');
    const headerQrBtn = document.getElementById('headerQrBtn');
    const notificationWrap = document.getElementById('notificationWrap');
    const navUserInfo = document.getElementById('navUserInfo');

    if (user) {
      if (headerQrBtn) headerQrBtn.style.display = '';
      if (notificationWrap) notificationWrap.style.display = '';
      if (navUserInfo) navUserInfo.style.display = 'flex';
      navUserName.innerText = user.name;
      navUserRole.innerText = user.role;
      authBtn.innerText = 'Logout';
      authBtn.onclick = () => auth.clearSession();

      let navHtml = `
        <button type="button" class="nav-item ${this.currentView === 'dashboard' ? 'active' : ''}" onclick="app.navigate('dashboard')">Dashboard</button>
      `;

      if (user.role === 'ADMIN' || user.role === 'MAINTENANCE') {
        navHtml += `
          <button type="button" class="nav-item ${this.currentView === 'maintenance' ? 'active' : ''}" onclick="app.navigate('maintenance')">Control Desk</button>
          <button type="button" class="nav-item ${this.currentView === 'campus-map' ? 'active' : ''}" onclick="app.navigate('campus-map')">Campus Map</button>
        `;
      } else {
        navHtml += `
          <button type="button" class="nav-item ${this.currentView === 'student' ? 'active' : ''}" onclick="app.navigate('student')">My Reports</button>
          <button type="button" class="nav-item ${this.currentView === 'campus-map' ? 'active' : ''}" onclick="app.navigate('campus-map')">Campus Map</button>
        `;
      }

      mainNav.innerHTML = navHtml;
    } else {
      if (headerQrBtn) headerQrBtn.style.display = 'none';
      if (notificationWrap) notificationWrap.style.display = 'none';
      if (navUserInfo) navUserInfo.style.display = 'none';
      authBtn.innerText = 'Sign In';
      authBtn.onclick = () => app.toggleAuthModal();
      mainNav.innerHTML = '';
    }
  },

  navigate(viewName) {
    this.currentView = viewName;
    const container = document.getElementById('mainContainer');
    const user = auth.user;

    this.updateUserUI();

    if (viewName === 'home') {
      this.renderHomePage(container);
    } else if (viewName === 'student-login' || viewName === 'tech-login' || viewName === 'login') {
      this.renderHomePage(container);
      this.toggleAuthModal();
    } else if (viewName === 'dashboard') {
      if (!user) {
        this.renderHomePage(container);
      } else if (user.role === 'ADMIN' || user.role === 'MAINTENANCE') {
        maintenanceDashboard.render(container);
      } else {
        studentDashboard.render(container);
      }
    } else if (viewName === 'student') {
      if (!user) {
        this.renderHomePage(container);
        this.toggleAuthModal();
      } else {
        studentDashboard.render(container);
      }
    } else if (viewName === 'maintenance' || viewName === 'admin') {
      if (!user) {
        this.renderHomePage(container);
        this.toggleAuthModal();
      } else {
        maintenanceDashboard.render(container);
      }
    } else if (viewName === 'campus-map') {
      campusMap.render(container);
    }
  },

  renderHomePage(container) {
    this.currentView = 'home';
    this.updateUserUI();

    container.innerHTML = `
      <div class="home-page">
        <section class="hero-panel">
          <span class="hero-eyebrow">Campus Infrastructure Platform</span>
          <h1>Campus Issue Reporting and Resolution Management</h1>
          <p class="hero-subtitle">
            Log facility faults with QR asset identification, monitor priority and SLA deadlines in real time, and verify repairs through documented photographic proof.
          </p>
          <div class="hero-actions">
            <button type="button" class="btn btn-primary" onclick="app.switchAuthTab('login'); app.toggleAuthModal();">Sign In to Portal</button>
            <button type="button" class="btn btn-outline" onclick="app.switchAuthTab('register'); app.toggleAuthModal();">Create Account</button>
          </div>
          ${this.demoMode ? '<p class="demo-disclaimer-note">Demo environment - Do not enter real information.</p>' : ''}
        </section>

        <section class="feature-grid">
          <article class="feature-card">
            <span class="feature-index">01  Asset Tracking</span>
            <h3>Instant QR Location Lookup</h3>
            <p>
              Scan QR labels affixed to projectors, power panels, and air conditioning units to automatically populate building, floor, room, and category fields.
            </p>
          </article>

          <article class="feature-card">
            <span class="feature-index">02  Priority and SLA</span>
            <h3>Rule-Based Triage Engine</h3>
            <p>
              Automated classification elevates electrical hazards and active leaks to critical priority with transparent SLA targets and early warning indicators.
            </p>
          </article>

          <article class="feature-card">
            <span class="feature-index">03  Verification</span>
            <h3>Documented Repair Proof</h3>
            <p>
              Technicians attach before-and-after repair evidence or HTTPS proof links so students can inspect and confirm completed work before closure.
            </p>
          </article>
        </section>

        <section class="workflow-strip">
          <div class="workflow-step">
            <span class="workflow-step-label">Step 1</span>
            <strong>Report Fault</strong>
            <span>Scan an asset QR code or select building and room manually.</span>
          </div>
          <div class="workflow-step">
            <span class="workflow-step-label">Step 2</span>
            <strong>Auto-Prioritize</strong>
            <span>Priority and SLA targets are assigned based on severity and risk.</span>
          </div>
          <div class="workflow-step">
            <span class="workflow-step-label">Step 3</span>
            <strong>Dispatch Team</strong>
            <span>Control desk routes the dispatch slip to the right technicians.</span>
          </div>
          <div class="workflow-step">
            <span class="workflow-step-label">Step 4</span>
            <strong>Verify Closure</strong>
            <span>Student reviews repair proof photo and confirms final resolution.</span>
          </div>
        </section>
      </div>
    `;
  },

  toggleAuthModal() {
    auth.showFormError('loginError', '');
    auth.showFormError('registerError', '');
    this.openModal('authModal');
  },

  switchAuthTab(tab) {
    const tabLogin = document.getElementById('tabLogin');
    const tabRegister = document.getElementById('tabRegister');
    document.querySelectorAll('#authTabs .auth-tab').forEach((t) => {
      t.classList.remove('active');
      t.setAttribute('aria-selected', 'false');
    });
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('registerForm').style.display = 'none';

    if (tab === 'login') {
      tabLogin.classList.add('active');
      tabLogin.setAttribute('aria-selected', 'true');
      document.getElementById('loginForm').style.display = 'block';
    } else if (tab === 'register') {
      tabRegister.classList.add('active');
      tabRegister.setAttribute('aria-selected', 'true');
      document.getElementById('registerForm').style.display = 'block';
    }
  },

  openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    this.lastFocusedElement = document.activeElement;
    modal.classList.add('show');
    const focusTarget = modal.querySelector('input:not([type="hidden"]), select, textarea, button:not(.modal-close)');
    if (focusTarget) {
      setTimeout(() => focusTarget.focus(), 50);
    }
  },

  closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    modal.classList.remove('show');
    if (this.lastFocusedElement && typeof this.lastFocusedElement.focus === 'function') {
      this.lastFocusedElement.focus();
      this.lastFocusedElement = null;
    }
  },

  showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    let label = 'Info';
    if (type === 'success') label = 'Success';
    if (type === 'error') label = 'Error';
    if (type === 'warning') label = 'Warning';

    toast.innerHTML = `<span class="toast-label">${label}</span><span>${this.escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 4000);
  },

  toggleNotifications() {
    const dropdown = document.getElementById('notificationDropdown');
    const bellBtn = document.getElementById('bellToggleBtn');
    if (!dropdown) return;
    const isOpen = dropdown.classList.toggle('show');
    if (bellBtn) bellBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) {
      this.fetchNotifications();
    }
  },

  async fetchNotifications() {
    if (!auth.token) return;
    const badge = document.getElementById('bellBadge');
    const list = document.getElementById('notificationList');
    if (!badge || !list) return;

    try {
      const res = await fetch('/api/notifications', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();

      if (data.success) {
        if (data.unreadCount > 0) {
          badge.innerText = data.unreadCount;
          badge.style.display = 'inline-flex';
        } else {
          badge.style.display = 'none';
        }

        if (!data.notifications || data.notifications.length === 0) {
          list.innerHTML = '<div class="empty-state compact">No notifications</div>';
          return;
        }

        list.innerHTML = data.notifications.map((n) => `
          <button type="button" class="notif-item ${n.is_read ? '' : 'unread'}" onclick="app.onNotificationClick(${n.id}, ${n.issue_id || 'null'})">
            <span class="notif-title">${this.escapeHtml(n.title)}</span>
            <span class="notif-msg">${this.escapeHtml(n.message)}</span>
            <span class="notif-time">${new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
          </button>
        `).join('');
      } else {
        list.innerHTML = `<div class="state-box error"><p>${this.escapeHtml(data.error || 'Could not load notifications.')}</p></div>`;
      }
    } catch (err) {
      list.innerHTML = '<div class="state-box error"><p>Network error loading notifications.</p></div>';
    }
  },

  async onNotificationClick(notifId, issueId) {
    try {
      await fetch(`/api/notifications/${notifId}/read`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const dropdown = document.getElementById('notificationDropdown');
      const bellBtn = document.getElementById('bellToggleBtn');
      if (dropdown) dropdown.classList.remove('show');
      if (bellBtn) bellBtn.setAttribute('aria-expanded', 'false');
      this.fetchNotifications();
      if (issueId) {
        this.viewIssueDetail(issueId);
      }
    } catch (err) {
      this.showToast('Could not mark notification as read', 'error');
    }
  },

  async markAllNotificationsRead() {
    if (!auth.token) return;
    try {
      await fetch('/api/notifications/all/read', {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      this.fetchNotifications();
    } catch (err) {
      this.showToast('Could not update notifications', 'error');
    }
  },

  startNotificationPolling() {
    this.fetchNotifications();
    setInterval(() => {
      if (auth.token) this.fetchNotifications();
    }, 15000);
  },

  async checkEmergencyAlerts() {
    const banner = document.getElementById('emergencyBanner');
    const text = document.getElementById('emergencyBannerText');
    if (!banner || !text) return;

    if (!auth.token) {
      banner.style.display = 'none';
      return;
    }

    try {
      const res = await fetch('/api/issues?priority=CRITICAL', {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();

      if (data.success && data.issues.length > 0) {
        const activeCritical = data.issues.find((i) => i.status !== 'CLOSED');
        if (activeCritical) {
          text.innerText = `Critical Safety Issue ${activeCritical.issue_code}: ${activeCritical.category} reported in ${activeCritical.building_code} Room ${activeCritical.room_number}.`;
          banner.style.display = 'block';
          banner.dataset.issueId = activeCritical.id;
        } else {
          banner.style.display = 'none';
        }
      } else {
        banner.style.display = 'none';
      }
    } catch (err) {
      banner.style.display = 'none';
    }
  },

  viewCriticalIssue() {
    const banner = document.getElementById('emergencyBanner');
    if (banner && banner.dataset.issueId) {
      this.viewIssueDetail(banner.dataset.issueId);
    }
  },

  async viewIssueDetail(issueId) {
    if (!auth.token) {
      this.showToast('Please sign in to view issue details', 'warning');
      this.toggleAuthModal();
      return;
    }

    const content = document.getElementById('issueDetailContent');
    if (content) {
      content.innerHTML = '<div class="state-box loading"><p>Loading issue details...</p></div>';
      this.openModal('issueDetailModal');
    }

    try {
      const res = await fetch(`/api/issues/${issueId}`, {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();

      if (!data.success) {
        content.innerHTML = `<div class="state-box error"><p>${this.escapeHtml(data.error || 'Could not load issue details.')}</p><button type="button" class="btn btn-outline-sm" onclick="app.viewIssueDetail(${issueId})">Retry</button></div>`;
        return;
      }

      const issue = data.issue;
      const timeline = data.timeline || [];
      const safeStatus = this.escapeHtml(issue.status.replace(/_/g, ' '));
      const safeBeforeUrl = this.isSafeHref(issue.before_image_url) ? this.escapeHtml(issue.before_image_url) : '';
      const safeAfterUrl = this.isSafeHref(issue.after_image_url) ? this.escapeHtml(issue.after_image_url) : '';

      content.innerHTML = `
        <div class="modal-header">
          <div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
            <h2>${this.escapeHtml(issue.issue_code)}</h2>
            <span class="status-badge status-${this.escapeHtml(issue.status.toLowerCase())}">${safeStatus}</span>
            <span class="badge badge-${this.escapeHtml(issue.priority.toLowerCase())}">${this.escapeHtml(issue.priority)}</span>
            <button type="button" class="btn btn-secondary-info btn-sm" onclick="app.openShareModal(${issue.id})">Share Details</button>
          </div>
          <p>Category: <strong>${this.escapeHtml(issue.category)}</strong> | Submitted by: <strong>${this.escapeHtml(issue.student_name || 'Student')}</strong></p>
        </div>

        <div class="info-callout">
          <strong>Priority Classification</strong>
          <p>${this.escapeHtml(issue.priority_reason || 'Standard rule-based priority.')}</p>
        </div>

        <div class="detail-meta-strip">
          <div class="detail-meta-item">
            <span class="detail-meta-label">Location</span>
            <span class="detail-meta-value">${this.escapeHtml(issue.building_name)} (${this.escapeHtml(issue.building_code)}), ${this.escapeHtml(issue.floor_name)}, Room ${this.escapeHtml(issue.room_number)}</span>
          </div>
          ${issue.asset_name ? `
          <div class="detail-meta-item">
            <span class="detail-meta-label">Asset</span>
            <span class="detail-meta-value">${this.escapeHtml(issue.asset_name)} [${this.escapeHtml(issue.asset_code)}]</span>
          </div>
          ` : ''}
          <div class="detail-meta-item">
            <span class="detail-meta-label">Assigned Team</span>
            <span class="detail-meta-value">${this.escapeHtml(issue.assigned_team_name || 'Auto-Assigned Specialty Team')} (${this.escapeHtml(issue.technician_name || 'Unassigned')})</span>
          </div>
        </div>

        <div class="detail-meta-strip">
          <div class="detail-meta-item">
            <span class="detail-meta-label">Reported Date</span>
            <span class="detail-meta-value">${new Date(issue.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </div>
          <div class="detail-meta-item">
            <span class="detail-meta-label">SLA Deadline</span>
            <span class="detail-meta-value">${issue.sla_deadline ? new Date(issue.sla_deadline).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Monitored'}</span>
          </div>
          <div class="detail-meta-item">
            <span class="detail-meta-label">Last Updated</span>
            <span class="detail-meta-value">${issue.updated_at ? new Date(issue.updated_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : new Date(issue.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </div>
          ${issue.resolved_at ? `
          <div class="detail-meta-item">
            <span class="detail-meta-label">Resolved Date</span>
            <span class="detail-meta-value emerald">${new Date(issue.resolved_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </div>
          ` : ''}
        </div>

        <div class="form-group">
          <label>Reported Description</label>
          <div class="description-box">${this.escapeHtml(issue.description)}</div>
        </div>

        <div class="proof-images-grid">
          <div class="proof-image-card">
            <label>Before Photo Proof (Student Upload)</label>
            <div class="proof-image-preview">
              ${safeBeforeUrl ?
                `<img src="${safeBeforeUrl}" alt="Before photo proof" onerror="this.parentElement.innerHTML='<div class=\\'empty-state compact\\'>Photo preview unavailable</div>'">` :
                '<div class="empty-state compact">No before image provided</div>'}
            </div>
          </div>
          <div class="proof-image-card">
            <label>After Resolution Proof (Technician Upload)</label>
            <div class="proof-image-preview">
              ${safeAfterUrl ?
                (safeAfterUrl.startsWith('https://') ?
                  `<div class="drive-proof-box">
                     <strong>External Proof Link Attached</strong>
                     <a href="${safeAfterUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary-info btn-sm">Open Proof Photo</a>
                   </div>` :
                  `<img src="${safeAfterUrl}" alt="After resolution photo" onerror="this.parentElement.innerHTML='<div class=\\'empty-state compact\\'>Resolution photo unavailable</div>'">`
                ) : '<div class="empty-state compact">Pending technician resolution proof</div>'}
            </div>
          </div>
        </div>

        ${issue.status === 'AWAITING_VERIFICATION' && auth.user.role === 'STUDENT' ? `
          <div class="verification-proof-box">
            <span class="badge badge-success">Action Required</span>
            <h3>Verify Infrastructure Resolution</h3>
            <p>The technician has submitted resolution proof. Confirm whether the issue has been resolved satisfactorily.</p>
            <div style="display:flex; gap:0.75rem; margin-top:1rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-success" style="flex:1;" onclick="studentDashboard.verifyResolution(${issue.id}, true)">Confirm and Close Issue</button>
              <button type="button" class="btn btn-danger" style="flex:1;" onclick="studentDashboard.openReopenModal(${issue.id})">Reject and Reopen Issue</button>
            </div>
          </div>
        ` : ''}

        ${(auth.user.role === 'MAINTENANCE' || auth.user.role === 'ADMIN') && issue.status !== 'CLOSED' ? `
          <div class="glass-panel" style="margin-top:1.25rem; margin-bottom:1.25rem;">
            <div class="panel-header">
              <h3 class="panel-title">Verification and Work Resolution</h3>
              <a href="https://drive.google.com/drive/folders/1LlHp7Xu_iHQm5Z3gjb1fmvGwgsYs6By4?usp=drive_link" target="_blank" rel="noopener noreferrer" class="btn btn-secondary-info btn-sm">Open Google Drive Folder</a>
            </div>

            <div class="info-callout">
              <strong>Worker Photo Proof Instructions</strong>
              <p>Field technicians upload after-fix photos to the shared campus Google Drive folder. Review the photo in Drive, then attach the HTTPS link or upload a JPEG/PNG/WEBP file below.</p>
            </div>

            <form onsubmit="app.handleTechStatusUpdate(event, ${issue.id})">
              <div id="techUpdateError" class="form-alert" role="alert" style="display: none;"></div>
              <div class="form-grid">
                <div class="form-group">
                  <label for="techUpdateStatus">Update Work Status</label>
                  <select id="techUpdateStatus" required>
                    <option value="IN_PROGRESS" ${issue.status === 'IN_PROGRESS' ? 'selected' : ''}>In Progress (Dispatched)</option>
                    <option value="RESOLVED" ${issue.status === 'RESOLVED' || issue.status === 'AWAITING_VERIFICATION' ? 'selected' : ''}>Resolved (Proof Verified)</option>
                  </select>
                </div>
                <div class="form-group">
                  <label for="techProofUrl">Proof Photo HTTPS Link</label>
                  <input type="url" id="techProofUrl" placeholder="https://drive.google.com/file/d/...">
                </div>
              </div>

              <div class="form-group">
                <label for="techProofImage">Or Upload Photo File (JPEG, PNG, WEBP, max 5MB)</label>
                <input type="file" id="techProofImage" accept="image/jpeg,image/png,image/webp">
              </div>

              <div class="form-group">
                <label for="techActionNotes">Verification Notes and Work Performed</label>
                <textarea id="techActionNotes" rows="2" maxlength="1000" placeholder="Describe the repair completed and verification performed."></textarea>
              </div>
              <button type="submit" class="btn btn-primary" id="techUpdateSubmitBtn">Save Status Update</button>
            </form>
          </div>
        ` : ''}

        <div style="margin-top:1.25rem;">
          <h3 style="font-size:1.05rem;">Audit Trail and Status History</h3>
          <div class="timeline">
            ${timeline.length === 0 ? '<div class="empty-state compact">No history recorded yet.</div>' : timeline.map((t) => `
              <div class="timeline-item">
                <div class="timeline-dot"></div>
                <div class="timeline-content">
                  <div class="timeline-head">
                    <strong>${this.escapeHtml(t.action)}</strong>
                    <span class="timeline-time">${new Date(t.timestamp).toLocaleString()}</span>
                  </div>
                  <p class="timeline-note">Actor: <strong>${this.escapeHtml(t.actor_name || 'System')}</strong>${t.notes ? ` | ${this.escapeHtml(t.notes)}` : ''}</p>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    } catch (err) {
      content.innerHTML = `<div class="state-box error"><p>Network error loading issue details.</p><button type="button" class="btn btn-outline-sm" onclick="app.viewIssueDetail(${issueId})">Retry</button></div>`;
    }
  },

  async handleTechStatusUpdate(e, issueId) {
    e.preventDefault();
    const errorEl = document.getElementById('techUpdateError');
    const submitBtn = document.getElementById('techUpdateSubmitBtn');
    if (errorEl) errorEl.style.display = 'none';

    const status = document.getElementById('techUpdateStatus').value;
    const notes = document.getElementById('techActionNotes').value;
    const imageFile = document.getElementById('techProofImage').files[0];
    const proofUrl = document.getElementById('techProofUrl') ? document.getElementById('techProofUrl').value.trim() : '';

    const formData = new FormData();
    formData.append('status', status);
    formData.append('notes', notes);
    if (proofUrl) formData.append('resolution_url', proofUrl);
    if (imageFile) formData.append('resolution_image', imageFile);

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Saving...';
    }

    try {
      const res = await fetch(`/api/issues/${issueId}/status`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${auth.token}` },
        body: formData
      });
      const data = await res.json();

      if (data.success) {
        this.closeModal('issueDetailModal');
        this.showToast(data.message || 'Issue status updated', 'success');
        this.checkEmergencyAlerts();
        if (this.currentView === 'student' || (this.currentView === 'dashboard' && auth.user && auth.user.role === 'STUDENT')) {
          studentDashboard.loadStudentIssues();
        } else if (document.getElementById('maintIssueGrid')) {
          maintenanceDashboard.loadIssues();
        }
      } else if (errorEl) {
        errorEl.textContent = data.error || 'Update failed.';
        errorEl.style.display = 'block';
      } else {
        this.showToast(data.error || 'Update failed', 'error');
      }
    } catch (err) {
      if (errorEl) {
        errorEl.textContent = 'Network error updating issue status.';
        errorEl.style.display = 'block';
      } else {
        this.showToast('Network error updating issue status', 'error');
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Save Status Update';
      }
    }
  },

  async openShareModal(issueId) {
    const content = document.getElementById('shareComplaintContent');
    if (content) {
      content.innerHTML = '<div class="state-box loading"><p>Preparing dispatch slip...</p></div>';
    }
    this.openModal('shareComplaintModal');

    try {
      const res = await fetch(`/api/issues/${issueId}`, {
        headers: { 'Authorization': `Bearer ${auth.token}` }
      });
      const data = await res.json();
      if (!data.success) {
        if (content) content.innerHTML = `<div class="state-box error"><p>${this.escapeHtml(data.error || 'Could not load issue details.')}</p></div>`;
        return;
      }

      const issue = data.issue;
      const code = String(issue.issue_code || '').startsWith('#') ? issue.issue_code : `#${issue.issue_code}`;
      const locationLine = `${issue.building_code || 'Building'} (${issue.building_name || ''})`;
      const floorLine = issue.floor_name || (issue.floor_number !== undefined ? `Floor ${issue.floor_number}` : 'N/A');
      const roomLine = issue.room_number ? `Room ${issue.room_number}` : 'General Area';
      const assetLine = issue.asset_name ? `${issue.asset_name} ${issue.asset_code ? `[${issue.asset_code}]` : ''}` : 'Not Specified';
      const reporterName = issue.student_name || 'Student';
      const reporterEmail = issue.student_email || 'campus student';
      const deadlineStr = issue.sla_deadline ? new Date(issue.sla_deadline).toLocaleString() : 'Monitored';
      const photoLink = issue.before_image_url ? `${window.location.origin}${issue.before_image_url}` : 'No photo uploaded';
      const driveFolder = 'https://drive.google.com/drive/folders/1LlHp7Xu_iHQm5Z3gjb1fmvGwgsYs6By4?usp=drive_link';

      const shareText =
`CAMFIX DISPATCH SLIP
Complaint ID: ${code}
----------------------------------------

LOCATION DETAILS
Building: ${locationLine}
Floor:    ${floorLine}
Room:     ${roomLine}
Asset:    ${assetLine}

ISSUE SPECIFICATIONS
Category: ${issue.category || 'General'}
Severity: ${issue.severity || 'Medium'}
Priority: ${issue.priority || 'MEDIUM'}
Status:   ${(issue.status || 'REPORTED').replace(/_/g, ' ')}

REPORTER
Name:     ${reporterName}
Email:    ${reporterEmail}

PROBLEM DESCRIPTION
${issue.description || 'No description provided.'}

TIMELINE AND VERIFICATION
SLA Deadline:  ${deadlineStr}
Student Photo: ${photoLink}
Drive Upload:  ${driveFolder}
Instructions:  Upload after-fix photo to the shared Google Drive folder above so the IT Tech Control Desk can verify and close the ticket.

----------------------------------------
Dispatched by CAMFIX Control Desk`;

      this.currentShareText = shareText;
      if (content) {
        content.innerHTML = `<div class="dispatch-slip-box">${this.escapeHtml(shareText)}</div>`;
      }
    } catch (err) {
      if (content) content.innerHTML = '<div class="state-box error"><p>Network error generating dispatch summary.</p></div>';
    }
  },

  escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  shareViaWhatsApp() {
    if (!this.currentShareText) return;
    const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(this.currentShareText)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    this.showToast('Opening WhatsApp share window', 'info');
  },

  shareViaEmail() {
    if (!this.currentShareText) return;
    const subject = encodeURIComponent('CAMFIX Maintenance Dispatch Slip');
    const body = encodeURIComponent(this.currentShareText);
    window.open(`mailto:?subject=${subject}&body=${body}`, '_blank');
    this.showToast('Opening email client', 'info');
  },

  async copyShareDetails() {
    if (!this.currentShareText) return;
    try {
      await navigator.clipboard.writeText(this.currentShareText);
      this.showToast('Complaint details copied to clipboard', 'success');
    } catch (err) {
      this.showToast('Could not access clipboard', 'error');
    }
  }
};

document.addEventListener('DOMContentLoaded', () => {
  app.init();
});
