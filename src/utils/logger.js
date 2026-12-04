const SENSITIVE_KEYS = new Set([
  'password',
  'currentPassword',
  'newPassword',
  'token',
  'accessToken',
  'refreshToken',
  'authorization',
  'secret',
  'tokenHash',
]);

const redactSensitive = (value, depth = 0) => {
  if (depth > 5 || value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitive(item, depth + 1));
  }
  if (typeof value === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(value)) {
      if (SENSITIVE_KEYS.has(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = redactSensitive(v, depth + 1);
      }
    }
    return clean;
  }
  return value;
};

const formatLog = (level, message, meta) => {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message,
  };
  if (meta && Object.keys(meta).length > 0) {
    entry.meta = redactSensitive(meta);
  }
  return JSON.stringify(entry);
};

const isTest = () => process.env.NODE_ENV === 'test';

const logger = {
  info(message, meta = {}) {
    if (!isTest()) {
      console.log(formatLog('info', message, meta));
    }
  },
  warn(message, meta = {}) {
    if (!isTest()) {
      console.warn(formatLog('warn', message, meta));
    }
  },
  error(message, meta = {}) {
    if (!isTest()) {
      console.error(formatLog('error', message, meta));
    }
  },
};

module.exports = logger;
