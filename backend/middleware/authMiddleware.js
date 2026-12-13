const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { ensureDbConnected } = require('../utils/dbHelper');
const { getJwtSecret } = require('../utils/jwtHelper');

const protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    token = req.headers.authorization.split(' ')[1];

    let jwtSecret;
    try {
      jwtSecret = getJwtSecret();
    } catch (configError) {
      console.error('Auth configuration error:', configError.message);
      return res.status(500).json({
        success: false,
        error: 'Server authentication configuration error.',
      });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, jwtSecret);
    } catch (error) {
      return res.status(401).json({
        success: false,
        error: 'Not authorized, token verification failed',
      });
    }

    if (!(await ensureDbConnected(res))) return;

    try {
      const user = await User.findById(decoded.id).select('-password');
      if (!user) {
        return res.status(401).json({
          success: false,
          error: 'User not found or token has expired',
        });
      }

      req.user = user;
      return next();
    } catch (error) {
      return res.status(503).json({
        success: false,
        error: 'Database error while verifying authenticated user.',
      });
    }
  }

  if (!token) {
    return res.status(401).json({
      success: false,
      error: 'Not authorized, no token provided',
    });
  }
};

module.exports = { protect };
