const { getDashboardAnalytics, getCampusMap } = require('../services/analyticsService');

async function dashboard(req, res, next) {
  try {
    const data = await getDashboardAnalytics();
    res.json({ success: true, ...data });
  } catch (err) {
    next(err);
  }
}

async function campusMap(req, res, next) {
  try {
    const mapData = await getCampusMap(req.user);
    res.json({ success: true, campusMap: mapData });
  } catch (err) {
    next(err);
  }
}

module.exports = { dashboard, campusMap };
