const DEV_FALLBACK_JWT_SECRET = 'projectlens_dev_jwt_secret_key_2026_super_secure';

const PLACEHOLDER_JWT_SECRETS = new Set([
  'your_strong_random_jwt_secret_here',
  'your_jwt_secret_here',
  'changeme',
  DEV_FALLBACK_JWT_SECRET,
]);

function isProductionRuntime() {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    Boolean(process.env.VERCEL_ENV)
  );
}

function getJwtSecret() {
  const raw = typeof process.env.JWT_SECRET === 'string' ? process.env.JWT_SECRET.trim() : '';

  if (raw && (!isProductionRuntime() || !PLACEHOLDER_JWT_SECRETS.has(raw))) {
    return raw;
  }

  if (isProductionRuntime()) {
    const err = new Error(
      'Server authentication configuration error: JWT_SECRET must be configured with a strong secret in production.'
    );
    err.statusCode = 500;
    err.code = 'JWT_SECRET_MISSING';
    throw err;
  }

  return raw || DEV_FALLBACK_JWT_SECRET;
}

module.exports = {
  getJwtSecret,
  isProductionRuntime,
  DEV_FALLBACK_JWT_SECRET,
};
