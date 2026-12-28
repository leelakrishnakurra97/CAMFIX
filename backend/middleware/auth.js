const jwt = require('jsonwebtoken');

const KNOWN_PLACEHOLDER_SECRETS = new Set([
  'replace-with-a-unique-random-secret',
  'your-secret-here',
  'changeme',
  'secret',
  'jwt_secret',
  'supersecret'
]);

const MIN_JWT_SECRET_LENGTH = 32;

function validateJwtSecret(secret) {
  if (!secret || typeof secret !== 'string') {
    throw new Error('JWT_SECRET must be set in the environment before starting the server.');
  }

  const trimmed = secret.trim();
  if (trimmed.length < MIN_JWT_SECRET_LENGTH) {
    throw new Error(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`);
  }

  if (KNOWN_PLACEHOLDER_SECRETS.has(trimmed.toLowerCase())) {
    throw new Error('JWT_SECRET cannot use a placeholder or default value.');
  }

  return trimmed;
}

const JWT_SECRET = validateJwtSecret(process.env.JWT_SECRET);

function signToken(payload, expiresIn = process.env.JWT_EXPIRES_IN || '24h') {
  return jwt.sign(payload, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn
  });
}

function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. No token provided.'
    });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Empty token.'
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] });
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({
      success: false,
      error: 'Invalid or expired token.'
    });
  }
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        error: 'Authentication required.'
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: insufficient permissions for this action.'
      });
    }

    next();
  };
}

module.exports = {
  signToken,
  verifyToken,
  requireRole,
  validateJwtSecret
};
