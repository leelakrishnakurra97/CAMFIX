class AppError extends Error {
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
  }
}

function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  let statusCode = err.statusCode || 500;
  let message = err.isOperational ? err.message : 'Internal server error.';
  let code = err.code || undefined;

  // Invalid JSON body from express.json()
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON request body.';
    code = 'INVALID_JSON';
  }

  // Multer upload errors
  if (err.name === 'MulterError') {
    statusCode = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    message =
      err.code === 'LIMIT_FILE_SIZE'
        ? 'Uploaded file exceeds the maximum allowed size.'
        : 'Invalid file upload request.';
    code = err.code;
  }

  // PostgreSQL error codes
  if (err.code === '22P02') {
    statusCode = 400;
    message = 'Invalid input format.';
  } else if (err.code === '23505') {
    statusCode = 409;
    message = 'A record with that unique value already exists.';
  } else if (err.code === '23503') {
    statusCode = 400;
    message = 'Referenced record does not exist.';
  } else if (err.code === '23502') {
    statusCode = 400;
    message = 'A required database field is missing.';
  }

  // SQLite error codes
  if (typeof err.message === 'string') {
    if (err.code === 'SQLITE_CONSTRAINT' || err.message.includes('UNIQUE constraint failed')) {
      statusCode = err.message.includes('UNIQUE') ? 409 : 400;
      message = err.message.includes('UNIQUE')
        ? 'A record with that unique value already exists.'
        : 'Database constraint violation.';
    }
  }

  if (statusCode >= 500) {
    console.error('[API Error]', err.message, process.env.NODE_ENV === 'production' ? '' : err.stack);
  }

  const payload = {
    success: false,
    error: message
  };

  if (code) {
    payload.code = code;
  }

  if (process.env.NODE_ENV === 'development' && statusCode >= 500) {
    payload.stack = err.stack;
  }

  res.status(statusCode).json(payload);
}

module.exports = errorHandler;
module.exports.AppError = AppError;
