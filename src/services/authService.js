const { User, RefreshToken, TokenBlacklist } = require('../models');
const { ROLES } = require('../config/constants');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  hashToken,
  parseDurationToMs,
} = require('../utils/jwt');

const issueTokensForUser = async (user, meta = {}) => {
  const { token: accessToken } = generateAccessToken(user);
  const { token: refreshToken, jti } = generateRefreshToken(user);

  const expiresAt = new Date(Date.now() + parseDurationToMs(env.jwtRefreshExpiresIn));

  await RefreshToken.create({
    user: user._id,
    tokenHash: hashToken(refreshToken),
    jti,
    expiresAt,
    userAgent: meta.userAgent || null,
    ipAddress: meta.ipAddress || null,
  });

  return {
    user: user.toJSON(),
    accessToken,
    refreshToken,
  };
};

const register = async (payload, meta = {}) => {
  const existing = await User.findOne({ email: payload.email }).lean();
  if (existing) {
    throw ApiError.conflict('An account with this email already exists');
  }

  // Strictly enforce sales_executive role for public self-registration
  const user = await User.create({
    name: payload.name,
    email: payload.email,
    phone: payload.phone,
    password: payload.password,
    role: ROLES.SALES_EXECUTIVE,
    team: payload.team || null,
    isActive: true,
  });

  return issueTokensForUser(user, meta);
};

const login = async ({ email, password }, meta = {}) => {
  const user = await User.findOne({ email }).select('+password +tokenVersion');
  if (!user) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  const isPasswordMatch = await user.comparePassword(password);
  if (!isPasswordMatch) {
    throw ApiError.unauthorized('Invalid email or password');
  }

  if (!user.isActive) {
    throw ApiError.forbidden('Your account is deactivated. Please contact an administrator.');
  }

  user.lastLoginAt = new Date();
  await user.save();

  return issueTokensForUser(user, meta);
};

const refreshTokens = async (rawRefreshToken, meta = {}) => {
  if (!rawRefreshToken) {
    throw ApiError.unauthorized('Refresh token is required');
  }

  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch (err) {
    throw ApiError.unauthorized('Invalid or expired refresh token');
  }

  const incomingHash = hashToken(rawRefreshToken);
  const storedToken = await RefreshToken.findOne({ tokenHash: incomingHash });

  if (!storedToken) {
    throw ApiError.unauthorized('Refresh token not recognized');
  }

  if (storedToken.revokedAt) {
    // Reuse detected: invalidate all user sessions
    await RefreshToken.updateMany(
      { user: storedToken.user, revokedAt: null },
      { revokedAt: new Date() }
    );
    await User.findByIdAndUpdate(storedToken.user, { $inc: { tokenVersion: 1 } });
    throw ApiError.unauthorized('Refresh token reuse detected. All sessions have been revoked.');
  }

  if (storedToken.expiresAt < new Date()) {
    throw ApiError.unauthorized('Refresh token has expired');
  }

  const user = await User.findById(decoded.sub).select('+tokenVersion');
  if (!user || !user.isActive) {
    throw ApiError.unauthorized('User account is inactive or no longer exists');
  }

  if ((user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
    throw ApiError.unauthorized('Session invalidated. Please login again.');
  }

  const { token: newAccessToken } = generateAccessToken(user);
  const { token: newRefreshToken, jti: newJti } = generateRefreshToken(user);
  const newHash = hashToken(newRefreshToken);

  storedToken.revokedAt = new Date();
  storedToken.replacedByHash = newHash;
  await storedToken.save();

  await RefreshToken.create({
    user: user._id,
    tokenHash: newHash,
    jti: newJti,
    expiresAt: new Date(Date.now() + parseDurationToMs(env.jwtRefreshExpiresIn)),
    userAgent: meta.userAgent || null,
    ipAddress: meta.ipAddress || null,
  });

  return {
    user: user.toJSON(),
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
  };
};

const logout = async ({ user, auth, rawRefreshToken }) => {
  if (auth && auth.jti) {
    const expiresAt = auth.exp
      ? new Date(auth.exp * 1000)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);

    await TokenBlacklist.updateOne(
      { jti: auth.jti },
      { $setOnInsert: { jti: auth.jti, user: user._id, expiresAt } },
      { upsert: true }
    );
  }

  if (rawRefreshToken) {
    const tokenHash = hashToken(rawRefreshToken);
    await RefreshToken.updateOne(
      { tokenHash, user: user._id, revokedAt: null },
      { revokedAt: new Date() }
    );
  }
};

const getProfile = async (userId) => {
  const user = await User.findById(userId).populate('manager', 'name email role');
  if (!user) {
    throw ApiError.notFound('User not found');
  }
  return user;
};

const updateProfile = async (userId, updates) => {
  const user = await User.findById(userId);
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  if (updates.name !== undefined) user.name = updates.name;
  if (updates.phone !== undefined) user.phone = updates.phone;

  await user.save();
  return user;
};

const changePassword = async (userId, { currentPassword, newPassword }, auth) => {
  const user = await User.findById(userId).select('+password +tokenVersion');
  if (!user) {
    throw ApiError.notFound('User not found');
  }

  const isMatch = await user.comparePassword(currentPassword);
  if (!isMatch) {
    throw ApiError.badRequest('Current password is incorrect');
  }

  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();

  await RefreshToken.updateMany(
    { user: user._id, revokedAt: null },
    { revokedAt: new Date() }
  );

  if (auth && auth.jti) {
    const expiresAt = auth.exp
      ? new Date(auth.exp * 1000)
      : new Date(Date.now() + 24 * 60 * 60 * 1000);
    await TokenBlacklist.updateOne(
      { jti: auth.jti },
      { $setOnInsert: { jti: auth.jti, user: user._id, expiresAt } },
      { upsert: true }
    );
  }
};

module.exports = {
  register,
  login,
  refreshTokens,
  logout,
  getProfile,
  updateProfile,
  changePassword,
};
