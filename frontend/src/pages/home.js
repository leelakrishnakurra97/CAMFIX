/**
 * Home landing page view.
 */

const homePage = {
  render(container) {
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
          ${app.demoMode ? '<p class="demo-disclaimer-note">Demo environment - Do not enter real information.</p>' : ''}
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
  }
};
