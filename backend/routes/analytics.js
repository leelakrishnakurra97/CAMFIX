const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { verifyToken, requireRole } = require('../middleware/auth');

// GET /api/analytics/dashboard (Admin & Maintenance overview)
router.get('/dashboard', verifyToken, requireRole('ADMIN', 'MAINTENANCE'), async (req, res, next) => {
  try {
    const issuesRes = await db.query(`
      SELECT i.id, i.category, i.priority, i.status, i.building_id, i.sla_deadline,
             i.created_at, i.updated_at, i.resolved_at
      FROM issues i
    `);
    const buildingsRes = await db.query('SELECT id, code, name FROM buildings ORDER BY code ASC');

    const rows = issuesRes.rows;
    const totalCount = rows.length;
    const nowMs = Date.now();

    let openCount = 0;
    let criticalCount = 0;
    let resolvedCount = 0;
    let closedCount = 0;
    let awaitingVerificationCount = 0;
    let breachedCount = 0;
    const resolutionDurations = [];
    const categoryCounts = new Map();
    const buildingCounts = new Map();
    const trendCounts = new Map();

    for (const b of buildingsRes.rows) {
      buildingCounts.set(b.id, { building_code: b.code, building_name: b.name, count: 0 });
    }

    for (const issue of rows) {
      if (['REPORTED', 'VERIFIED', 'ASSIGNED', 'IN_PROGRESS', 'REOPENED'].includes(issue.status)) {
        openCount += 1;
      }
      if (issue.priority === 'CRITICAL' && !['CLOSED', 'RESOLVED'].includes(issue.status)) {
        criticalCount += 1;
      }
      if (issue.status === 'RESOLVED') resolvedCount += 1;
      if (issue.status === 'CLOSED') closedCount += 1;
      if (issue.status === 'AWAITING_VERIFICATION') awaitingVerificationCount += 1;

      if (issue.sla_deadline) {
        const deadlineMs = new Date(issue.sla_deadline).getTime();
        if (!['CLOSED', 'RESOLVED'].includes(issue.status)) {
          if (deadlineMs < nowMs) breachedCount += 1;
        } else {
          const completedMs = new Date(issue.resolved_at || issue.updated_at).getTime();
          if (completedMs > deadlineMs) breachedCount += 1;
        }
      }

      if (['CLOSED', 'RESOLVED', 'AWAITING_VERIFICATION'].includes(issue.status)) {
        const startMs = new Date(issue.created_at).getTime();
        const endMs = new Date(issue.resolved_at || issue.updated_at).getTime();
        if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs >= startMs) {
          resolutionDurations.push((endMs - startMs) / (1000 * 60 * 60));
        }
      }

      categoryCounts.set(issue.category, (categoryCounts.get(issue.category) || 0) + 1);

      if (buildingCounts.has(issue.building_id)) {
        buildingCounts.get(issue.building_id).count += 1;
      }

      const dateKey = new Date(issue.created_at).toISOString().slice(0, 10);
      if (!trendCounts.has(dateKey)) {
        trendCounts.set(dateKey, { report_date: dateKey, total: 0, closed: 0 });
      }
      const trendEntry = trendCounts.get(dateKey);
      trendEntry.total += 1;
      if (issue.status === 'CLOSED') trendEntry.closed += 1;
    }

    const slaCompliance = totalCount > 0
      ? Math.max(0, Math.round(((totalCount - breachedCount) / totalCount) * 100))
      : 100;

    const avgResolutionHours = resolutionDurations.length > 0
      ? Number((resolutionDurations.reduce((sum, h) => sum + h, 0) / resolutionDurations.length).toFixed(1))
      : null;

    const byCategory = Array.from(categoryCounts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);

    const byBuilding = Array.from(buildingCounts.values())
      .sort((a, b) => b.count - a.count);

    const trend = Array.from(trendCounts.values())
      .sort((a, b) => a.report_date.localeCompare(b.report_date))
      .slice(-14);

    res.json({
      success: true,
      kpis: {
        total: totalCount,
        open: openCount,
        critical: criticalCount,
        resolved: resolvedCount,
        closed: closedCount,
        awaitingVerification: awaitingVerificationCount,
        slaCompliancePercentage: slaCompliance,
        breachedCount,
        avgResolutionHours
      },
      charts: {
        byCategory,
        byBuilding,
        trend
      },
      insights: {
        mostReportedBuilding: byBuilding[0] && byBuilding[0].count > 0 ? byBuilding[0].building_name : 'N/A',
        mostCommonCategory: byCategory[0] ? byCategory[0].category : 'N/A'
      }
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/analytics/campus-map (Role-aware: students only see aggregate counts + their own issues)
router.get('/campus-map', verifyToken, async (req, res, next) => {
  try {
    const isStaff = req.user.role === 'ADMIN' || req.user.role === 'MAINTENANCE';

    const buildingsRes = await db.query('SELECT * FROM buildings ORDER BY code ASC');
    const floorsRes = await db.query('SELECT * FROM floors ORDER BY floor_number ASC');
    const roomsRes = await db.query('SELECT * FROM rooms ORDER BY room_number ASC');
    const issuesRes = await db.query(`
      SELECT i.id, i.issue_code, i.student_id, i.category, i.priority, i.status,
             i.building_id, i.floor_id, i.room_id, r.room_number
      FROM issues i
      JOIN rooms r ON i.room_id = r.id
      WHERE i.status NOT IN ('CLOSED')
    `);

    const mapData = buildingsRes.rows.map((building) => {
      const bFloors = floorsRes.rows
        .filter((f) => f.building_id === building.id)
        .map((floor) => {
          const fRooms = roomsRes.rows
            .filter((r) => r.floor_id === floor.id)
            .map((room) => {
              const roomIssues = issuesRes.rows.filter((i) => i.room_id === room.id);
              const criticalCount = roomIssues.filter((i) => i.priority === 'CRITICAL').length;
              const visibleIssues = isStaff
                ? roomIssues
                : roomIssues.filter((i) => i.student_id === req.user.id);

              return {
                ...room,
                issues: visibleIssues.map(({ student_id, ...rest }) => rest),
                issue_count: roomIssues.length,
                has_critical: criticalCount > 0
              };
            });
          const floorIssueCount = fRooms.reduce((acc, r) => acc + r.issue_count, 0);
          return {
            ...floor,
            rooms: fRooms,
            issue_count: floorIssueCount
          };
        });

      const totalBuildingIssues = bFloors.reduce((acc, f) => acc + f.issue_count, 0);
      return {
        ...building,
        floors: bFloors,
        total_issues: totalBuildingIssues
      };
    });

    res.json({ success: true, campusMap: mapData });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
