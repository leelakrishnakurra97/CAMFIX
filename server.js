const express = require('express');
const path = require('path');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
require('dotenv').config();

// Fail fast on missing/weak JWT_SECRET before mounting routes or listening
require('./backend/middleware/auth');

const db = require('./backend/config/db');
const seed = require('./backend/database/seed');
const errorHandler = require('./backend/middleware/errorHandler');

const authRoutes = require('./backend/routes/auth');
const usersRoutes = require('./backend/routes/users');
const buildingsRoutes = require('./backend/routes/buildings');
const assetsRoutes = require('./backend/routes/assets');
const issuesRoutes = require('./backend/routes/issues');
const assignmentsRoutes = require('./backend/routes/assignments');
const slaRoutes = require('./backend/routes/sla');
const notificationsRoutes = require('./backend/routes/notifications');
const analyticsRoutes = require('./backend/routes/analytics');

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

  // Security headers
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net', 'https://unpkg.com'],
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
  }));

  // Restricted CORS: allow only explicitly configured origins (same-origin requests have no Origin header)
  app.use(cors({
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: false
  }));

  // Body parsing limits
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  // Rate limiters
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

  // Public non-sensitive health & config endpoints
  app.get('/api/health', async (req, res) => {
    try {
      await db.query('SELECT 1 as ok');
      res.json({
        success: true,
        status: 'ok',
        db: db.isSQLite() ? 'sqlite' : 'postgresql'
      });
    } catch (err) {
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

  // Static files (uploaded images served with nosniff and no dotfiles)
  app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads'), {
    dotfiles: 'deny',
    setHeaders(res) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    }
  }));
  app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny' }));

  // API routes
  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/buildings', buildingsRoutes);
  app.use('/api/assets', assetsRoutes);
  app.use('/api/issues', issuesRoutes);
  app.use('/api/assignments', assignmentsRoutes);
  app.use('/api/sla', slaRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/analytics', analyticsRoutes);

  // SPA fallback & API 404
  app.use((req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ success: false, error: 'API endpoint not found.' });
    }
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  app.use(errorHandler);
  return app;
}

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  try {
    console.log('Initializing CAMFIX server...');
    await seed();

    const app = createApp();
    const server = app.listen(PORT, () => {
      console.log(`CAMFIX is running at http://localhost:${PORT}`);
      console.log(`Demo mode: ${process.env.DEMO_MODE === 'true' ? 'enabled' : 'disabled'}`);
    });
    return server;
  } catch (err) {
    console.error('Failed to start CAMFIX server:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { createApp, startServer };
