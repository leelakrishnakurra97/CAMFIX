const { AppError } = require('./errorHandler');

const ALLOWED_ROLES = ['STUDENT', 'MAINTENANCE', 'ADMIN'];

const ALLOWED_CATEGORIES = [
  'Electrical',
  'Plumbing',
  'HVAC',
  'Furniture',
  'IT/Network',
  'Projector/AV',
  'Washroom',
  'Safety',
  'Other'
];

const ALLOWED_SEVERITIES = ['Low', 'Medium', 'High', 'Critical'];
const ALLOWED_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
const ALLOWED_STATUSES = [
  'REPORTED',
  'VERIFIED',
  'ASSIGNED',
  'IN_PROGRESS',
  'RESOLVED',
  'AWAITING_VERIFICATION',
  'CLOSED',
  'REOPENED'
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ASSET_ID_RE = /^[A-Za-z0-9_-]{3,50}$/;

function parsePositiveInt(value, fieldName = 'id') {
  if (value === undefined || value === null || value === '') {
    throw new AppError(`${fieldName} is required.`, 400, 'VALIDATION_ERROR');
  }
  const str = String(value).trim();
  if (!/^\d+$/.test(str)) {
    throw new AppError(`${fieldName} must be a positive integer.`, 400, 'VALIDATION_ERROR');
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new AppError(`${fieldName} must be a positive integer.`, 400, 'VALIDATION_ERROR');
  }
  return num;
}

function parseOptionalPositiveInt(value, fieldName) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return parsePositiveInt(value, fieldName);
}

function validateEmail(value) {
  if (typeof value !== 'string') {
    throw new AppError('Valid email address is required.', 400, 'VALIDATION_ERROR');
  }
  const normalized = value.trim().toLowerCase();
  if (normalized.length > 150 || !EMAIL_RE.test(normalized)) {
    throw new AppError('Valid email address is required.', 400, 'VALIDATION_ERROR');
  }
  return normalized;
}

function validatePassword(value, { minLength = 8 } = {}) {
  if (typeof value !== 'string') {
    throw new AppError('Password is required.', 400, 'VALIDATION_ERROR');
  }
  if (value.length < minLength) {
    throw new AppError(`Password must be at least ${minLength} characters long.`, 400, 'VALIDATION_ERROR');
  }
  if (value.length > 128) {
    throw new AppError('Password cannot exceed 128 characters.', 400, 'VALIDATION_ERROR');
  }
  return value;
}

function validateText(value, { fieldName = 'Field', required = true, minLength = 1, maxLength = 500 } = {}) {
  if (value === undefined || value === null) {
    if (required) {
      throw new AppError(`${fieldName} is required.`, 400, 'VALIDATION_ERROR');
    }
    return null;
  }
  if (typeof value !== 'string') {
    throw new AppError(`${fieldName} must be text.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (!trimmed) {
    if (required) {
      throw new AppError(`${fieldName} is required.`, 400, 'VALIDATION_ERROR');
    }
    return null;
  }
  if (trimmed.length < minLength) {
    throw new AppError(
      `${fieldName} must be at least ${minLength} characters long.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  if (trimmed.length > maxLength) {
    throw new AppError(`${fieldName} cannot exceed ${maxLength} characters.`, 400, 'VALIDATION_ERROR');
  }
  return trimmed;
}

function validateEnum(value, allowed, fieldName, { caseInsensitive = false, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) {
      throw new AppError(`${fieldName} is required.`, 400, 'VALIDATION_ERROR');
    }
    return null;
  }
  if (typeof value !== 'string') {
    throw new AppError(`Invalid ${fieldName}.`, 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (caseInsensitive) {
    const match = allowed.find((item) => item.toLowerCase() === trimmed.toLowerCase());
    if (!match) {
      throw new AppError(
        `Invalid ${fieldName}. Allowed values: ${allowed.join(', ')}.`,
        400,
        'VALIDATION_ERROR'
      );
    }
    return match;
  }
  if (!allowed.includes(trimmed)) {
    throw new AppError(
      `Invalid ${fieldName}. Allowed values: ${allowed.join(', ')}.`,
      400,
      'VALIDATION_ERROR'
    );
  }
  return trimmed;
}

function validateAssetCode(value) {
  const code = validateText(value, { fieldName: 'Asset ID', required: true, minLength: 3, maxLength: 50 });
  if (!ASSET_ID_RE.test(code)) {
    throw new AppError(
      'Asset ID may only contain letters, numbers, hyphens, and underscores.',
      400,
      'VALIDATION_ERROR'
    );
  }
  return code;
}

function validateSafeUrl(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  if (typeof value !== 'string') {
    throw new AppError('Proof URL must be a valid string.', 400, 'VALIDATION_ERROR');
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 255) {
    throw new AppError('Proof URL cannot exceed 255 characters.', 400, 'VALIDATION_ERROR');
  }
  if (/^\/uploads\/[A-Za-z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AppError('Proof URL must be a valid https:// URL.', 400, 'VALIDATION_ERROR');
  }
  if (parsed.protocol !== 'https:') {
    throw new AppError('Proof URL must use https://.', 400, 'VALIDATION_ERROR');
  }
  return parsed.toString();
}

function validatePositiveNumber(value, fieldName, { max = 8760 } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > max) {
    throw new AppError(`${fieldName} must be a positive number up to ${max}.`, 400, 'VALIDATION_ERROR');
  }
  return num;
}

module.exports = {
  ALLOWED_ROLES,
  ALLOWED_CATEGORIES,
  ALLOWED_SEVERITIES,
  ALLOWED_PRIORITIES,
  ALLOWED_STATUSES,
  parsePositiveInt,
  parseOptionalPositiveInt,
  validateEmail,
  validatePassword,
  validateText,
  validateEnum,
  validateAssetCode,
  validateSafeUrl,
  validatePositiveNumber
};
