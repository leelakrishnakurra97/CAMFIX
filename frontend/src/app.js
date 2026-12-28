const app = {
  currentView: 'dashboard',
  demoMode: false,

  async init() {
    auth.init();
    modal.bindGlobalEvents();
    this.updateUserUI();
    this.navigate(auth.user ? 'dashboard' : 'home');
    await this.loadAppConfig();
    notifications.startPolling();
    if (auth.token) {
      this.checkEmergencyAlerts();
    }
  },

  async loadAppConfig() {
    try {
      const { data } = await api.request('/api/config', { authRequired: false });
      if (data.success && data.demoMode) {
        this.demoMode = true;
        const banner = document.getElementById('demoModeBanner');
        const creds = document.getElementById('demoCredentialsBox');
        const footer = document.getElementById('footerStatusText');
        if (banner) banner.style.display = 'block';
        if (creds) creds.style.display = 'block';
        if (footer) footer.textContent = 'Demo environment - Do not enter real information.';
      }
    } catch {
      // Non-blocking config lookup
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

      let navHtml = `<button type="button" class="nav-item ${this.currentView === 'dashboard' ? 'active' : ''}" onclick="app.navigate('dashboard')">Dashboard</button>`;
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
      homePage.render(container);
    } else if (viewName === 'student-login' || viewName === 'tech-login' || viewName === 'login') {
      homePage.render(container);
      this.toggleAuthModal();
    } else if (viewName === 'dashboard') {
      if (!user) homePage.render(container);
      else if (user.role === 'ADMIN' || user.role === 'MAINTENANCE') maintenanceDashboard.render(container);
      else studentDashboard.render(container);
    } else if (viewName === 'student') {
      if (!user) { homePage.render(container); this.toggleAuthModal(); }
      else studentDashboard.render(container);
    } else if (viewName === 'maintenance' || viewName === 'admin') {
      if (!user) { homePage.render(container); this.toggleAuthModal(); }
      else maintenanceDashboard.render(container);
    } else if (viewName === 'campus-map') {
      campusMap.render(container);
    }
  },

  toggleAuthModal() {
    auth.showFormError('loginError', '');
    auth.showFormError('registerError', '');
    modal.open('authModal');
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

  async checkEmergencyAlerts() {
    const banner = document.getElementById('emergencyBanner');
    const text = document.getElementById('emergencyBannerText');
    if (!banner || !text) return;
    if (!auth.token) {
      banner.style.display = 'none';
      return;
    }

    try {
      const { data } = await api.request('/api/issues?priority=CRITICAL');
      if (data.success && data.issues.length > 0) {
        const activeCritical = data.issues.find((i) => i.status !== 'CLOSED');
        if (activeCritical) {
          text.innerText = `Critical Safety Issue ${activeCritical.issue_code}: ${activeCritical.category} reported in ${activeCritical.building_code} Room ${activeCritical.room_number}.`;
          banner.style.display = 'block';
          banner.dataset.issueId = activeCritical.id;
          return;
        }
      }
      banner.style.display = 'none';
    } catch {
      banner.style.display = 'none';
    }
  },

  viewCriticalIssue() {
    const banner = document.getElementById('emergencyBanner');
    if (banner && banner.dataset.issueId) issueDetail.open(banner.dataset.issueId);
  },

  // Facade methods used across page components and HTML handlers
  openModal: (id) => modal.open(id),
  closeModal: (id) => modal.close(id),
  showToast: (msg, type) => dom.showToast(msg, type),
  escapeHtml: (text) => dom.escapeHtml(text),
  isSafeHref: (url) => dom.isSafeHref(url),
  toggleNotifications: () => notifications.toggle(),
  markAllNotificationsRead: () => notifications.markAllRead(),
  viewIssueDetail: (id) => issueDetail.open(id),
  openShareModal: (id) => issueDetail.openShareModal(id),
  shareViaWhatsApp: () => issueDetail.shareViaWhatsApp(),
  shareViaEmail: () => issueDetail.shareViaEmail(),
  copyShareDetails: () => issueDetail.copyShareDetails()
};

document.addEventListener('DOMContentLoaded', () => {
  app.init();
});
