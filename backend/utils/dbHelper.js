const mongoose = require('mongoose');

const DB_UNAVAILABLE_MESSAGE =
  'Database connection is unavailable. Please verify MongoDB credentials and network access.';

/**
 * Check whether Mongoose currently has an active connection (readyState === 1).
 */
const isDbConnected = () => mongoose.connection.readyState === 1;

/**
 * Guard route handlers/middleware against issuing queries while Mongoose is disconnected.
 * Sends HTTP 503 and returns false when unavailable.
 */
const ensureDbConnected = (res) => {
  if (!isDbConnected()) {
    res.status(503).json({
      success: false,
      error: DB_UNAVAILABLE_MESSAGE,
    });
    return false;
  }
  return true;
};

module.exports = {
  isDbConnected,
  ensureDbConnected,
  DB_UNAVAILABLE_MESSAGE,
};
