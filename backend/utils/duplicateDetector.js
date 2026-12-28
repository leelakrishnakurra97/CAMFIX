/**
 * CAMFIX Duplicate Report Detector
 * Rule-based similarity engine checking active asset issues or same room + category within 24 hours.
 */

const db = require('../config/db');

const DUPLICATE_WINDOW_HOURS = 24;

async function checkForDuplicates(assetId, roomId, category) {
  try {
    // 1. Active non-closed issue for the exact same asset
    if (assetId) {
      const assetDupes = await db.query(
        `SELECT i.id, i.issue_code, i.description, i.created_at, i.status, u.name as reporter_name,
                (SELECT COUNT(*) FROM issues d WHERE d.parent_issue_id = i.id OR d.id = i.id) as dupe_count
         FROM issues i
         LEFT JOIN users u ON i.student_id = u.id
         WHERE i.asset_id = $1
           AND i.status NOT IN ('CLOSED')
           AND i.is_duplicate = false
         ORDER BY i.created_at ASC
         LIMIT 1`,
        [assetId]
      );

      if (assetDupes.rows.length > 0) {
        const primary = assetDupes.rows[0];
        return {
          isDuplicate: true,
          primaryIssue: {
            id: primary.id,
            issue_code: primary.issue_code,
            status: primary.status,
            created_at: primary.created_at,
            reporter_name: primary.reporter_name,
            total_reports: parseInt(primary.dupe_count || 1, 10)
          },
          reason: `Potential duplicate issue detected. Asset already has active issue ${primary.issue_code}.`
        };
      }
    }

    // 2. Active non-closed issue in the same room and category within the last 24 hours
    // Cross-DB compatible timestamp comparison (computed in JS)
    if (roomId && category) {
      const cutoffMs = Date.now() - DUPLICATE_WINDOW_HOURS * 60 * 60 * 1000;
      const roomDupes = await db.query(
        `SELECT i.id, i.issue_code, i.description, i.created_at, i.status, u.name as reporter_name,
                (SELECT COUNT(*) FROM issues d WHERE d.parent_issue_id = i.id OR d.id = i.id) as dupe_count
         FROM issues i
         LEFT JOIN users u ON i.student_id = u.id
         WHERE i.room_id = $1
           AND LOWER(i.category) = LOWER($2)
           AND i.status NOT IN ('CLOSED')
           AND i.is_duplicate = false
         ORDER BY i.created_at ASC`,
        [roomId, category]
      );

      const recentMatch = roomDupes.rows.find((row) => {
        const raw = String(row.created_at || '');
        const normalized = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
        const createdMs = new Date(normalized).getTime();
        return Number.isFinite(createdMs) && createdMs >= cutoffMs;
      });

      if (recentMatch) {
        return {
          isDuplicate: true,
          primaryIssue: {
            id: recentMatch.id,
            issue_code: recentMatch.issue_code,
            status: recentMatch.status,
            created_at: recentMatch.created_at,
            reporter_name: recentMatch.reporter_name,
            total_reports: parseInt(recentMatch.dupe_count || 1, 10)
          },
          reason: `Potential duplicate issue detected. Room has active ${category} issue ${recentMatch.issue_code}.`
        };
      }
    }

    return {
      isDuplicate: false,
      primaryIssue: null,
      reason: 'No duplicate issue detected.'
    };
  } catch (err) {
    console.error('Duplicate detection error:', err.message);
    return { isDuplicate: false, primaryIssue: null, reason: 'Error checking duplicates.' };
  }
}

module.exports = {
  checkForDuplicates,
  DUPLICATE_WINDOW_HOURS
};
