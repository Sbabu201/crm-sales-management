const authService = require('../services/authService');
const ApiResponse = require('../utils/ApiResponse');
const asyncHandler = require('../utils/asyncHandler');
const env = require('../config/env');
const { parseDurationToMs } = require('../utils/jwt');

const setRefreshCookie = (res, refreshToken) => {
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    maxAge: parseDurationToMs(env.jwtRefreshExpiresIn),
    path: `${env.apiPrefix}/auth`,
  });
};

const clearRefreshCookie = (res) => {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: `${env.apiPrefix}/auth`,
  });
};

const getRequestMeta = (req) => ({
  userAgent: req.get('user-agent'),
  ipAddress: req.ip,
});

const register = asyncHandler(async (req, res) => {
  const result = await authService.register(req.body, getRequestMeta(req));
  setRefreshCookie(res, result.refreshToken);
  return ApiResponse.created(res, 'User registered successfully', result);
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body, getRequestMeta(req));
  setRefreshCookie(res, result.refreshToken);
  return ApiResponse.ok(res, 'Logged in successfully', result);
});

const refreshToken = asyncHandler(async (req, res) => {
  const rawToken = req.body.refreshToken || req.cookies?.refreshToken;
  const result = await authService.refreshTokens(rawToken, getRequestMeta(req));
  setRefreshCookie(res, result.refreshToken);
  return ApiResponse.ok(res, 'Tokens refreshed successfully', result);
});

const logout = asyncHandler(async (req, res) => {
  const rawToken = req.body?.refreshToken || req.cookies?.refreshToken;
  await authService.logout({
    user: req.user,
    auth: req.auth,
    rawRefreshToken: rawToken,
  });
  clearRefreshCookie(res);
  return ApiResponse.ok(res, 'Logged out successfully', null);
});

const getMe = asyncHandler(async (req, res) => {
  const user = await authService.getProfile(req.user._id);
  return ApiResponse.ok(res, 'Profile fetched successfully', user);
});

const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateProfile(req.user._id, req.body);
  return ApiResponse.ok(res, 'Profile updated successfully', user);
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user._id, req.body, req.auth);
  clearRefreshCookie(res);
  return ApiResponse.ok(res, 'Password changed successfully. Please login again.', null);
});

module.exports = {
  register,
  login,
  refreshToken,
  logout,
  getMe,
  updateMe,
  changePassword,
};
