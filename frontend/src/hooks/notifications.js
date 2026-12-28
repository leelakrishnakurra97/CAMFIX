/**
 * Notifications dropdown and polling controller.
 */

const notifications = {
  intervalId: null,

  startPolling() {
    this.fetch();
    if (this.intervalId) clearInterval(this.intervalId);
    this.intervalId = setInterval(() => {
      if (auth.token) this.fetch();
    }, 15000);
  },

  toggle() {
    const dropdown = document.getElementById('notificationDropdown');
    const bellBtn = document.getElementById('bellToggleBtn');
    if (!dropdown) return;
    const isOpen = dropdown.classList.toggle('show');
    if (bellBtn) bellBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) this.fetch();
  },

  closeDropdown() {
    const dropdown = document.getElementById('notificationDropdown');
    const bellBtn = document.getElementById('bellToggleBtn');
    if (dropdown && dropdown.classList.contains('show')) {
      dropdown.classList.remove('show');
      if (bellBtn) bellBtn.setAttribute('aria-expanded', 'false');
    }
  },

  handleOutsideClick(target) {
    const wrap = document.getElementById('notificationWrap');
    const dropdown = document.getElementById('notificationDropdown');
    if (wrap && dropdown && dropdown.classList.contains('show') && !wrap.contains(target)) {
      this.closeDropdown();
    }
  },

  async fetch() {
    if (!auth.token) return;
    const badge = document.getElementById('bellBadge');
    const list = document.getElementById('notificationList');
    if (!badge || !list) return;

    try {
      const { data } = await api.request('/api/notifications');
      if (!data.success) {
        list.innerHTML = `<div class="state-box error"><p>${dom.escapeHtml(data.error || 'Could not load notifications.')}</p></div>`;
        return;
      }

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

      list.innerHTML = data.notifications
        .map(
          (n) => `
        <button type="button" class="notif-item ${n.is_read ? '' : 'unread'}" onclick="notifications.onItemClick(${n.id}, ${n.issue_id || 'null'})">
          <span class="notif-title">${dom.escapeHtml(n.title)}</span>
          <span class="notif-msg">${dom.escapeHtml(n.message)}</span>
          <span class="notif-time">${new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </button>
      `
        )
        .join('');
    } catch {
      list.innerHTML = '<div class="state-box error"><p>Network error loading notifications.</p></div>';
    }
  },

  async onItemClick(notifId, issueId) {
    try {
      await api.request(`/api/notifications/${notifId}/read`, { method: 'PATCH' });
      this.closeDropdown();
      this.fetch();
      if (issueId) app.viewIssueDetail(issueId);
    } catch {
      dom.showToast('Could not mark notification as read', 'error');
    }
  },

  async markAllRead() {
    if (!auth.token) return;
    try {
      await api.request('/api/notifications/all/read', { method: 'PATCH' });
      this.fetch();
    } catch {
      dom.showToast('Could not update notifications', 'error');
    }
  }
};
