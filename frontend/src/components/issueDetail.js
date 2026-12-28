/**
 * Issue Detail modal, technician resolution update form, and dispatch slip share modal.
 */

const issueDetail = {
  currentShareText: '',

  handleImageError(imgEl, label) {
    if (!imgEl || !imgEl.parentElement) return;
    const notice = document.createElement('div');
    notice.className = 'empty-state compact';
    notice.textContent = `${label} unavailable. Uploaded proof images are temporary in this demo and may be cleared after a server restart.`;
    imgEl.parentElement.replaceChildren(notice);
  },

  async open(issueId) {
    if (!auth.token) {
      dom.showToast('Please sign in to view issue details', 'warning');
      app.toggleAuthModal();
      return;
    }

    const content = document.getElementById('issueDetailContent');
    if (content) {
      content.innerHTML = '<div class="state-box loading"><p>Loading issue details...</p></div>';
      modal.open('issueDetailModal');
    }

    try {
      const { data } = await api.request(`/api/issues/${issueId}`);
      if (!data.success) {
        content.innerHTML = `<div class="state-box error"><p>${dom.escapeHtml(data.error || 'Could not load issue details.')}</p><button type="button" class="btn btn-outline-sm" onclick="issueDetail.open(${issueId})">Retry</button></div>`;
        return;
      }

      const issue = data.issue;
      const timeline = data.timeline || [];
      const safeStatus = dom.escapeHtml(issue.status.replace(/_/g, ' '));
      const safeBeforeUrl = dom.isSafeHref(issue.before_image_url)
        ? dom.escapeHtml(issue.before_image_url)
        : '';
      const safeAfterUrl = dom.isSafeHref(issue.after_image_url) ? dom.escapeHtml(issue.after_image_url) : '';

      content.innerHTML = `
        <div class="modal-header">
          <div style="display:flex; gap:0.5rem; align-items:center; flex-wrap:wrap;">
            <h2>${dom.escapeHtml(issue.issue_code)}</h2>
            <span class="status-badge status-${dom.escapeHtml(issue.status.toLowerCase())}">${safeStatus}</span>
            <span class="badge badge-${dom.escapeHtml(issue.priority.toLowerCase())}">${dom.escapeHtml(issue.priority)}</span>
            <button type="button" class="btn btn-secondary-info btn-sm" onclick="issueDetail.openShareModal(${issue.id})">Share Details</button>
          </div>
          <p>Category: <strong>${dom.escapeHtml(issue.category)}</strong> | Submitted by: <strong>${dom.escapeHtml(issue.student_name || 'Student')}</strong></p>
        </div>

        <div class="info-callout">
          <strong>Priority Classification</strong>
          <p>${dom.escapeHtml(issue.priority_reason || 'Standard rule-based priority.')}</p>
        </div>

        <div class="detail-meta-strip">
          <div class="detail-meta-item">
            <span class="detail-meta-label">Location</span>
            <span class="detail-meta-value">${dom.escapeHtml(issue.building_name)} (${dom.escapeHtml(issue.building_code)}), ${dom.escapeHtml(issue.floor_name)}, Room ${dom.escapeHtml(issue.room_number)}</span>
          </div>
          ${
            issue.asset_name
              ? `
          <div class="detail-meta-item">
            <span class="detail-meta-label">Asset</span>
            <span class="detail-meta-value">${dom.escapeHtml(issue.asset_name)} [${dom.escapeHtml(issue.asset_code)}]</span>
          </div>
          `
              : ''
          }
          <div class="detail-meta-item">
            <span class="detail-meta-label">Assigned Team</span>
            <span class="detail-meta-value">${dom.escapeHtml(issue.assigned_team_name || 'Auto-Assigned Specialty Team')} (${dom.escapeHtml(issue.technician_name || 'Unassigned')})</span>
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
          ${
            issue.resolved_at
              ? `
          <div class="detail-meta-item">
            <span class="detail-meta-label">Resolved Date</span>
            <span class="detail-meta-value emerald">${new Date(issue.resolved_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </div>
          `
              : ''
          }
        </div>

        <div class="form-group">
          <label>Reported Description</label>
          <div class="description-box">${dom.escapeHtml(issue.description)}</div>
        </div>

        <div class="proof-images-grid">
          <div class="proof-image-card">
            <label>Before Photo Proof (Student Upload)</label>
            <div class="proof-image-preview">
              ${
                safeBeforeUrl
                  ? `<img src="${safeBeforeUrl}" alt="Before photo proof" onerror="issueDetail.handleImageError(this, 'Before photo')">`
                  : '<div class="empty-state compact">No before image provided</div>'
              }
            </div>
          </div>
          <div class="proof-image-card">
            <label>After Resolution Proof (Technician Upload)</label>
            <div class="proof-image-preview">
              ${
                safeAfterUrl
                  ? safeAfterUrl.startsWith('https://')
                    ? `<div class="drive-proof-box">
                     <strong>External Proof Link Attached</strong>
                     <a href="${safeAfterUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-secondary-info btn-sm">Open Proof Photo</a>
                   </div>`
                    : `<img src="${safeAfterUrl}" alt="After resolution photo" onerror="issueDetail.handleImageError(this, 'Resolution photo')">`
                  : '<div class="empty-state compact">Pending technician resolution proof</div>'
              }
            </div>
          </div>
        </div>

        ${
          issue.status === 'AWAITING_VERIFICATION' && auth.user.role === 'STUDENT'
            ? `
          <div class="verification-proof-box">
            <span class="badge badge-success">Action Required</span>
            <h3>Verify Infrastructure Resolution</h3>
            <p>The technician has submitted resolution proof. Confirm whether the issue has been resolved satisfactorily.</p>
            <div style="display:flex; gap:0.75rem; margin-top:1rem; flex-wrap:wrap;">
              <button type="button" class="btn btn-success" style="flex:1;" onclick="studentDashboard.verifyResolution(${issue.id}, true)">Confirm and Close Issue</button>
              <button type="button" class="btn btn-danger" style="flex:1;" onclick="studentDashboard.openReopenModal(${issue.id})">Reject and Reopen Issue</button>
            </div>
          </div>
        `
            : ''
        }

        ${
          (auth.user.role === 'MAINTENANCE' || auth.user.role === 'ADMIN') && issue.status !== 'CLOSED'
            ? `
          <div class="glass-panel" style="margin-top:1.25rem; margin-bottom:1.25rem;">
            <div class="panel-header">
              <h3 class="panel-title">Verification and Work Resolution</h3>
              <a href="https://drive.google.com/drive/folders/1LlHp7Xu_iHQm5Z3gjb1fmvGwgsYs6By4?usp=drive_link" target="_blank" rel="noopener noreferrer" class="btn btn-secondary-info btn-sm">Open Google Drive Folder</a>
            </div>

            <div class="info-callout">
              <strong>Worker Photo Proof Instructions</strong>
              <p>Field technicians upload after-fix photos to the shared campus Google Drive folder. Review the photo in Drive, then attach the HTTPS link or upload a JPEG/PNG/WEBP file below.</p>
            </div>

            <form onsubmit="issueDetail.handleTechStatusUpdate(event, ${issue.id})">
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
                <p class="text-sub" style="font-size:0.78rem;">Demo notice: uploaded files are temporary and may be cleared after a server restart. Use an HTTPS link for persistent proof.</p>
              </div>

              <div class="form-group">
                <label for="techActionNotes">Verification Notes and Work Performed</label>
                <textarea id="techActionNotes" rows="2" maxlength="1000" placeholder="Describe the repair completed and verification performed."></textarea>
              </div>
              <button type="submit" class="btn btn-primary" id="techUpdateSubmitBtn">Save Status Update</button>
            </form>
          </div>
        `
            : ''
        }

        <div style="margin-top:1.25rem;">
          <h3 style="font-size:1.05rem;">Audit Trail and Status History</h3>
          <div class="timeline">
            ${
              timeline.length === 0
                ? '<div class="empty-state compact">No history recorded yet.</div>'
                : timeline
                    .map(
                      (t) => `
              <div class="timeline-item">
                <div class="timeline-dot"></div>
                <div class="timeline-content">
                  <div class="timeline-head">
                    <strong>${dom.escapeHtml(t.action)}</strong>
                    <span class="timeline-time">${new Date(t.timestamp).toLocaleString()}</span>
                  </div>
                  <p class="timeline-note">Actor: <strong>${dom.escapeHtml(t.actor_name || 'System')}</strong>${t.notes ? ` | ${dom.escapeHtml(t.notes)}` : ''}</p>
                </div>
              </div>
            `
                    )
                    .join('')
            }
          </div>
        </div>
      `;
    } catch {
      content.innerHTML = `<div class="state-box error"><p>Network error loading issue details.</p><button type="button" class="btn btn-outline-sm" onclick="issueDetail.open(${issueId})">Retry</button></div>`;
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
    const proofUrl = document.getElementById('techProofUrl')
      ? document.getElementById('techProofUrl').value.trim()
      : '';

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
      const { data } = await api.request(`/api/issues/${issueId}/status`, {
        method: 'PATCH',
        body: formData
      });
      if (data.success) {
        modal.close('issueDetailModal');
        dom.showToast(data.message || 'Issue status updated', 'success');
        app.checkEmergencyAlerts();
        if (
          app.currentView === 'student' ||
          (app.currentView === 'dashboard' && auth.user && auth.user.role === 'STUDENT')
        ) {
          studentDashboard.loadStudentIssues();
        } else if (document.getElementById('maintIssueGrid')) {
          maintenanceDashboard.loadIssues();
        }
      } else if (errorEl) {
        errorEl.textContent = data.error || 'Update failed.';
        errorEl.style.display = 'block';
      } else {
        dom.showToast(data.error || 'Update failed', 'error');
      }
    } catch {
      if (errorEl) {
        errorEl.textContent = 'Network error updating issue status.';
        errorEl.style.display = 'block';
      } else {
        dom.showToast('Network error updating issue status', 'error');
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
    if (content) content.innerHTML = '<div class="state-box loading"><p>Preparing dispatch slip...</p></div>';
    modal.open('shareComplaintModal');

    try {
      const { data } = await api.request(`/api/issues/${issueId}`);
      if (!data.success) {
        if (content)
          content.innerHTML = `<div class="state-box error"><p>${dom.escapeHtml(data.error || 'Could not load issue details.')}</p></div>`;
        return;
      }

      const issue = data.issue;
      const code = String(issue.issue_code || '').startsWith('#') ? issue.issue_code : `#${issue.issue_code}`;
      const locationLine = `${issue.building_code || 'Building'} (${issue.building_name || ''})`;
      const floorLine =
        issue.floor_name || (issue.floor_number !== undefined ? `Floor ${issue.floor_number}` : 'N/A');
      const roomLine = issue.room_number ? `Room ${issue.room_number}` : 'General Area';
      const assetLine = issue.asset_name
        ? `${issue.asset_name} ${issue.asset_code ? `[${issue.asset_code}]` : ''}`
        : 'Not Specified';
      const reporterName = issue.student_name || 'Student';
      const reporterEmail = issue.student_email || 'campus student';
      const deadlineStr = issue.sla_deadline ? new Date(issue.sla_deadline).toLocaleString() : 'Monitored';
      const photoLink = issue.before_image_url
        ? `${window.location.origin}${issue.before_image_url}`
        : 'No photo uploaded';
      const driveFolder =
        'https://drive.google.com/drive/folders/1LlHp7Xu_iHQm5Z3gjb1fmvGwgsYs6By4?usp=drive_link';

      const shareText = `CAMFIX DISPATCH SLIP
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
      if (content) content.innerHTML = `<div class="dispatch-slip-box">${dom.escapeHtml(shareText)}</div>`;
    } catch {
      if (content)
        content.innerHTML =
          '<div class="state-box error"><p>Network error generating dispatch summary.</p></div>';
    }
  },

  shareViaWhatsApp() {
    if (!this.currentShareText) return;
    window.open(
      `https://api.whatsapp.com/send?text=${encodeURIComponent(this.currentShareText)}`,
      '_blank',
      'noopener,noreferrer'
    );
    dom.showToast('Opening WhatsApp share window', 'info');
  },

  shareViaEmail() {
    if (!this.currentShareText) return;
    window.open(
      `mailto:?subject=${encodeURIComponent('CAMFIX Maintenance Dispatch Slip')}&body=${encodeURIComponent(this.currentShareText)}`,
      '_blank'
    );
    dom.showToast('Opening email client', 'info');
  },

  async copyShareDetails() {
    if (!this.currentShareText) return;
    try {
      await navigator.clipboard.writeText(this.currentShareText);
      dom.showToast('Complaint details copied to clipboard', 'success');
    } catch {
      dom.showToast('Could not access clipboard', 'error');
    }
  }
};
