const mongoose = require('mongoose');
const { isProductionRuntime } = require('./jwtHelper');

const DB_UNAVAILABLE_MESSAGE =
  'Database connection is unavailable. Please verify MongoDB credentials and network access.';
const LOCAL_FALLBACK_MONGO_URI = 'mongodb://localhost:27017/projectlens';

const GLOBAL_CACHE_KEY = '__projectlensMongoCache';

function getMongoCache() {
  if (!globalThis[GLOBAL_CACHE_KEY]) {
    globalThis[GLOBAL_CACHE_KEY] = {
      conn: null,
      promise: null,
      uri: null,
    };
  }
  return globalThis[GLOBAL_CACHE_KEY];
}

function resetMongoCache() {
  const cache = getMongoCache();
  cache.conn = null;
  cache.promise = null;
  cache.uri = null;
}

function normalizeMongoUri(rawUri) {
  if (typeof rawUri !== 'string') return '';
  let uri = rawUri.trim();
  if (
    (uri.startsWith('"') && uri.endsWith('"')) ||
    (uri.startsWith("'") && uri.endsWith("'"))
  ) {
    uri = uri.slice(1, -1).trim();
  }
  return uri;
}

function getMongoConfig() {
  const rawMongoEnv = process.env.MONGO_URI || process.env.MONGODB_URI || '';
  const source = process.env.MONGO_URI
    ? 'MONGO_URI'
    : process.env.MONGODB_URI
    ? 'MONGODB_URI'
    : 'local-fallback';
  const normalized = normalizeMongoUri(rawMongoEnv);

  if (!normalized && isProductionRuntime()) {
    return {
      uri: '',
      source: 'missing',
      hasExplicitEnv: false,
    };
  }

  return {
    uri: normalized || LOCAL_FALLBACK_MONGO_URI,
    source,
    hasExplicitEnv: Boolean(process.env.MONGO_URI || process.env.MONGODB_URI),
  };
}

function formatSafeMongoError(err) {
  if (err && (err.code === 8000 || /bad auth|authentication failed/i.test(err.message || ''))) {
    return 'Authentication failed (AtlasError code 8000). Verify the database username and password in MongoDB Atlas -> Database Access match MONGO_URI (and URL-encode special characters in the password).';
  }
  return err?.message || 'Failed to connect to MongoDB cluster. Set MONGO_URI.';
}

/**
 * Connect to MongoDB using a global cached promise across serverless invocations.
 */
async function connectToDatabase(options = {}) {
  const mongooseInstance = options.mongooseInstance || mongoose;
  const cache = options.cache || getMongoCache();

  if (mongooseInstance.connection?.readyState === 1) {
    cache.conn = mongooseInstance.connection;
    return cache.conn;
  }

  const resolvedUri =
    typeof options.mongoUri === 'string'
      ? normalizeMongoUri(options.mongoUri)
      : getMongoConfig().uri;

  if (!resolvedUri) {
    const err = new Error('MONGO_URI is not configured for production deployment.');
    err.code = 'MONGO_URI_MISSING';
    throw err;
  }

  if (!cache.promise || cache.uri !== resolvedUri) {
    cache.uri = resolvedUri;
    cache.promise = Promise.resolve()
      .then(() =>
        mongooseInstance.connect(resolvedUri, {
          serverSelectionTimeoutMS: options.serverSelectionTimeoutMS || 5000,
        })
      )
      .then(() => {
        cache.conn = mongooseInstance.connection;
        cache.promise = null;
        return cache.conn;
      })
      .catch((err) => {
        cache.conn = null;
        cache.promise = null;
        throw err;
      });
  }

  return cache.promise;
}

/**
 * Check whether Mongoose currently has an active connection (readyState === 1).
 */
const isDbConnected = (mongooseInstance = mongoose) =>
  mongooseInstance.connection?.readyState === 1;

/**
 * Ensure MongoDB is connected, awaiting any in-flight or cold-start connection.
 * Sends HTTP 503 and returns false when unavailable.
 */
const ensureDbConnected = async (res, options = {}) => {
  const mongooseInstance = options.mongooseInstance || mongoose;
  if (isDbConnected(mongooseInstance)) {
    return true;
  }

  try {
    await connectToDatabase({ ...options, mongooseInstance });
    if (isDbConnected(mongooseInstance)) {
      return true;
    }
  } catch (err) {
    console.error('MongoDB Connection Warning:', formatSafeMongoError(err));
  }

  if (res && typeof res.status === 'function') {
    res.status(503).json({
      success: false,
      error: DB_UNAVAILABLE_MESSAGE,
    });
  }
  return false;
};

module.exports = {
  isDbConnected,
  ensureDbConnected,
  connectToDatabase,
  getMongoConfig,
  normalizeMongoUri,
  formatSafeMongoError,
  getMongoCache,
  resetMongoCache,
  DB_UNAVAILABLE_MESSAGE,
};
