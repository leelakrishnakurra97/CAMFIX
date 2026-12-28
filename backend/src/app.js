const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const db = require('./config/db');
const errorHandler = require('./middleware/errorHandler');
const { uploadsDir } = require('./middleware/upload');

const authRoutes = require('./routes/auth');
const usersRoutes = require('./routes/users');
const buildingsRoutes = require('./routes/buildings');
const assetsRoutes = require('./routes/assets');
const issuesRoutes = require('./routes/issues');
const assignmentsRoutes = require('./routes/assignments');
const slaRoutes = require('./routes/sla');
const notificationsRoutes = require('./routes/notifications');
const analyticsRoutes = require('./routes/analytics');

const FRONTEND_DIR = path.join(__dirname, '..', '..', 'frontend');

function parseAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGINS || process.env.CORS_ORIGIN || '';
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function createApp() {
  const app = express();
  const allowedOrigins = parseAllowedOrigins();

  app.disable('x-powered-by');

  if (process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production') {
    app.set('trust proxy', 1);
  }

  // Security headers (tightened CSP after removing unused Chart.js CDN)
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
          scriptSrcAttr: ["'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          mediaSrc: ["'self'", 'blob:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null
        }
      },
      crossOriginEmbedderPolicy: false
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOrigins.includes(origin)) return callback(null, true);
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization'],
      credentials: false
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const apiWindowMs = (Number(process.env.API_RATE_LIMIT_WINDOW_MIN) || 15) * 60 * 1000;
  const apiLimiter = rateLimit({
    windowMs: apiWindowMs,
    max: Number(process.env.API_RATE_LIMIT_MAX) || 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many requests. Please try again later.' }
  });

  const authWindowMs = (Number(process.env.AUTH_RATE_LIMIT_WINDOW_MIN) || 15) * 60 * 1000;
  const authLimiter = rateLimit({
    windowMs: authWindowMs,
    max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many authentication attempts. Please try again later.' }
  });

  app.use('/api', apiLimiter);

  app.get('/api/health', async (req, res) => {
    try {
      await db.query('SELECT 1 as ok');
      res.json({
        success: true,
        status: 'ok',
        db: db.isSQLite() ? 'sqlite' : 'postgresql'
      });
    } catch {
      res.status(503).json({
        success: false,
        status: 'error',
        error: 'Database unavailable.'
      });
    }
  });

  app.get('/api/config', (req, res) => {
    res.json({
      success: true,
      demoMode: process.env.DEMO_MODE === 'true'
    });
  });

  // Uploaded images & generated QR PNGs live outside frontend/ and are served with nosniff
  app.use(
    '/uploads',
    express.static(uploadsDir, {
      dotfiles: 'deny',
      setHeaders(res) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
      }
    })
  );

  app.use(express.static(FRONTEND_DIR, { dotfiles: 'deny' }));

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/buildings', buildingsRoutes);
  app.use('/api/assets', assetsRoutes);
  app.use('/api/issues', issuesRoutes);
  app.use('/api/assignments', assignmentsRoutes);
  app.use('/api/sla', slaRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/analytics', analyticsRoutes);

  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ success: false, error: 'API endpoint not found.' });
    }
    res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
  });

  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
