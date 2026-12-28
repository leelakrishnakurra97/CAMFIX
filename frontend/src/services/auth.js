/**
 * CAMFIX Client Auth Service
 * Manages JWT token, user session, and login/registration flows.
 */

const auth = {
  token: localStorage.getItem('camfix_token') || null,
  user: JSON.parse(localStorage.getItem('camfix_user') || 'null'),

  init() {
    if (this.token && !this.user) {
      this.fetchUser();
    }
  },

  setSession(token, user) {
    this.token = token;
    this.user = user;
    localStorage.setItem('camfix_token', token);
    localStorage.setItem('camfix_user', JSON.stringify(user));
    app.updateUserUI();
    notifications.fetch();
    app.checkEmergencyAlerts();
  },

  clearSession() {
    this.token = null;
    this.user = null;
    localStorage.removeItem('camfix_token');
    localStorage.removeItem('camfix_user');
    const banner = document.getElementById('emergencyBanner');
    if (banner) banner.style.display = 'none';
    app.updateUserUI();
    app.navigate('home');
  },

  showFormError(elementId, message) {
    const el = document.getElementById(elementId);
    if (!el) return;
    if (!message) {
      el.textContent = '';
      el.style.display = 'none';
      return;
    }
    el.textContent = message;
    el.style.display = 'block';
  },

  prefillDemoEmail(email) {
    const emailInput = document.getElementById('loginEmail');
    const passInput = document.getElementById('loginPassword');
    if (emailInput) emailInput.value = email;
    if (passInput) {
      passInput.value = '';
      passInput.focus();
    }
  },

  async handleLogin(e) {
    e.preventDefault();
    this.showFormError('loginError', '');
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;
    const submitBtn = document.getElementById('loginSubmitBtn');

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing In...';
    }

    try {
      const { data } = await api.request('/api/auth/login', {
        method: 'POST',
        body: { email, password },
        authRequired: false
      });

      if (data.success) {
        this.setSession(data.token, data.user);
        document.getElementById('loginPassword').value = '';
        modal.close('authModal');
        dom.showToast(`Welcome back, ${data.user.name}`, 'success');
        app.navigate('dashboard');
      } else {
        this.showFormError('loginError', data.error || 'Login failed.');
      }
    } catch {
      this.showFormError('loginError', 'Network error during login. Please try again.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In';
      }
    }
  },

  async handleRegister(e) {
    e.preventDefault();
    this.showFormError('registerError', '');
    const name = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value;
    const submitBtn = document.getElementById('registerSubmitBtn');

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Creating Account...';
    }

    try {
      const { data } = await api.request('/api/auth/register', {
        method: 'POST',
        body: { name, email, password },
        authRequired: false
      });

      if (data.success) {
        this.setSession(data.token, data.user);
        document.getElementById('regPassword').value = '';
        modal.close('authModal');
        dom.showToast('Student account created successfully', 'success');
        app.navigate('dashboard');
      } else {
        this.showFormError('registerError', data.error || 'Registration failed.');
      }
    } catch {
      this.showFormError('registerError', 'Network error during registration. Please try again.');
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Create Account';
      }
    }
  },

  async fetchUser() {
    if (!this.token) return;
    try {
      const { data } = await api.request('/api/auth/me');
      if (data.success) {
        this.user = data.user;
        localStorage.setItem('camfix_user', JSON.stringify(data.user));
        app.updateUserUI();
      } else {
        this.clearSession();
      }
    } catch {
      // Non-fatal: keep session intact on transient network failure
    }
  }
};
