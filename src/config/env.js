const path = require('path');
const dotenv = require('dotenv');

if (process.env.NODE_ENV !== 'test') {
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 5000,
  apiPrefix: process.env.API_PREFIX || '/api/v1',
  mongodbUri:
    process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/crm_sales_db?replicaSet=rs0',
  jwtAccessSecret:
    process.env.JWT_ACCESS_SECRET || 'dev_crm_access_secret_change_in_production_64chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'dev_crm_refresh_secret_change_in_production_64chars',
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  bcryptSaltRounds: Number(process.env.BCRYPT_SALT_ROUNDS) || (process.env.NODE_ENV === 'test' ? 8 : 12),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  cookieSameSite: process.env.COOKIE_SAME_SITE || 'lax',
  corsOrigin: process.env.CORS_ORIGIN || '*',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX) || 200,
  authRateLimitWindowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX) || 30,
  defaultPageSize: Number(process.env.DEFAULT_PAGE_SIZE) || 10,
  maxPageSize: Number(process.env.MAX_PAGE_SIZE) || 100,
  seedAdminName: process.env.SEED_ADMIN_NAME || 'System Admin',
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL || 'admin@crm.local',
  seedAdminPhone: process.env.SEED_ADMIN_PHONE || '+14155550100',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || 'Admin@123456',
};

if (env.nodeEnv === 'production') {
  if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be set in production');
  }
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set in production');
  }
}

module.exports = env;
