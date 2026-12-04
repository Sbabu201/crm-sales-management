const { User, TokenBlacklist } = require('../models');
const { verifyAccessToken } = require('../utils/jwt');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const extractToken = (req) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.accessToken) {
    return req.cookies.accessToken;
  }
  return null;
};

const authenticate = asyncHandler(async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    throw ApiError.unauthorized('Authentication token is missing');
  }

  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw ApiError.unauthorized('Authentication token has expired');
    }
    throw ApiError.unauthorized('Invalid authentication token');
  }

  if (decoded.jti) {
    const blacklisted = await TokenBlacklist.exists({ jti: decoded.jti });
    if (blacklisted) {
      throw ApiError.unauthorized('Session has been logged out');
    }
  }

  const user = await User.findById(decoded.sub).select('+tokenVersion');
  if (!user) {
    throw ApiError.unauthorized('User associated with token no longer exists');
  }

  if (!user.isActive) {
    throw ApiError.unauthorized('User account is deactivated');
  }

  if ((user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
    throw ApiError.unauthorized('Token is no longer valid. Please login again');
  }

  req.user = user;
  req.auth = {
    jti: decoded.jti,
    exp: decoded.exp,
  };

  next();
});

const authorize = (...allowedRoles) => (req, res, next) => {
  if (!req.user) {
    return next(ApiError.unauthorized('Authentication required'));
  }

  if (!allowedRoles.includes(req.user.role)) {
    return next(
      ApiError.forbidden('You do not have permission to access this resource')
    );
  }

  return next();
};

module.exports = {
  authenticate,
  authorize,
};
