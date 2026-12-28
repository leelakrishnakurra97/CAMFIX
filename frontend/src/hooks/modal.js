/**
 * Accessible modal state helper: focus management, Escape & backdrop dismissal.
 */

const modal = {
  lastFocusedElement: null,

  open(modalId) {
    const el = document.getElementById(modalId);
    if (!el) return;
    this.lastFocusedElement = document.activeElement;
    el.classList.add('show');
    const focusTarget = el.querySelector(
      'input:not([type="hidden"]), select, textarea, button:not(.modal-close)'
    );
    if (focusTarget) {
      setTimeout(() => focusTarget.focus(), 50);
    }
  },

  close(modalId) {
    const el = document.getElementById(modalId);
    if (!el) return;
    el.classList.remove('show');
    if (this.lastFocusedElement && typeof this.lastFocusedElement.focus === 'function') {
      this.lastFocusedElement.focus();
      this.lastFocusedElement = null;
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
          this.close(topModal.id);
        }
        if (typeof notifications !== 'undefined') {
          notifications.closeDropdown();
        }
      }
    });

    document.addEventListener('click', (e) => {
      if (e.target.classList && e.target.classList.contains('modal-overlay')) {
        if (e.target.id === 'qrScannerModal' && typeof qrScanner !== 'undefined') {
          qrScanner.stopCamera();
        }
        this.close(e.target.id);
      }

      if (typeof notifications !== 'undefined') {
        notifications.handleOutsideClick(e.target);
      }
    });
  }
};
