/**
 * DOM & formatting utilities (HTML escaping, safe href checks, toast alerts)
 */

const dom = {
  escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  isSafeHref(url) {
    if (!url || typeof url !== 'string') return false;
    if (/^\/(uploads|src\/assets)\/[A-Za-z0-9._-]+$/.test(url)) return true;
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:';
    } catch {
      return false;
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
  }
};
