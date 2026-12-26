/**
 * CAMFIX Campus Issue Distribution Map Controller
 */

const campusMap = {
  async render(container) {
    container.innerHTML = `
      <div class="glass-panel">
        <div class="panel-header">
          <div>
            <h2 class="panel-title">Campus Infrastructure Distribution Map</h2>
          </div>
          <button type="button" class="btn btn-outline-sm" onclick="campusMap.loadMap()">Refresh Map</button>
        </div>

        <div class="map-legend">
          <span class="legend-item"><span class="legend-swatch clean"></span>Clear</span>
          <span class="legend-item"><span class="legend-swatch warning"></span>Active Issues</span>
          <span class="legend-item"><span class="legend-swatch critical"></span>Critical Issue</span>
        </div>

        <div class="campus-map-grid" id="campusMapGrid">
          <div class="empty-state">Loading campus map...</div>
        </div>
      </div>
    `;

    await this.loadMap();
  },

  async loadMap() {
    try {
      const res = await fetch('/api/analytics/campus-map', {
        headers: auth.token ? { 'Authorization': `Bearer ${auth.token}` } : {}
      });
      const data = await res.json();

      if (data.success) {
        this.renderMapGrid(data.campusMap);
      } else {
        const grid = document.getElementById('campusMapGrid');
        if (grid) grid.innerHTML = `<div class="empty-state">${app.escapeHtml(data.error || 'Sign in to view campus distribution data.')}</div>`;
      }
    } catch (err) {
      console.error('Failed to load campus map:', err);
    }
  },

  renderMapGrid(buildings) {
    const grid = document.getElementById('campusMapGrid');
    if (!grid) return;

    if (!buildings || buildings.length === 0) {
      grid.innerHTML = '<div class="empty-state">No campus building data available.</div>';
      return;
    }

    grid.innerHTML = buildings.map((b) => {
      const hasIssues = b.total_issues > 0;
      const hasCritical = b.floors.some((f) => f.rooms.some((r) => r.has_critical));

      let cardClass = 'map-building-card';
      if (hasCritical) cardClass += ' has-critical';
      else if (hasIssues) cardClass += ' has-issues';

      return `
        <div class="${cardClass}">
          <div class="map-building-head">
            <h3>${app.escapeHtml(b.code)} - ${app.escapeHtml(b.name)}</h3>
            <span class="badge ${hasCritical ? 'badge-critical' : (hasIssues ? 'badge-high' : 'badge-success')}">
              ${b.total_issues} Active
            </span>
          </div>

          <p class="text-sub" style="font-size:0.82rem;">${app.escapeHtml(b.description || '')}</p>

          ${b.floors.map((f) => `
            <div class="map-floor-row">
              <span class="map-floor-label">${app.escapeHtml(f.name)}</span>
              <div class="map-room-pills">
                ${f.rooms.map((r) => {
                  let pillClass = 'clean';
                  if (r.has_critical) pillClass = 'critical';
                  else if (r.issue_count > 0) pillClass = 'warning';

                  return `
                    <span class="room-pill ${pillClass}" title="${r.issue_count} active issue(s) in ${app.escapeHtml(r.name)}">
                      Room ${app.escapeHtml(r.room_number)}${r.issue_count > 0 ? ` (${r.issue_count})` : ''}
                    </span>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `;
    }).join('');
  }
};
