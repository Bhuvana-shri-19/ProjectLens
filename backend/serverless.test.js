const assert = require('assert');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');
const { PassThrough } = require('stream');
const mongoose = require('mongoose');

const {
  ensureDbConnected,
  resetMongoCache,
  DB_UNAVAILABLE_MESSAGE,
} = require('./utils/dbHelper');
const { getJwtSecret, isProductionRuntime } = require('./utils/jwtHelper');

function requestApp(app, { method = 'GET', urlPath = '/', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    socket.remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = urlPath;

    const payload = body !== null ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const normalizedHeaders = {};
    for (const [k, v] of Object.entries(headers)) {
      normalizedHeaders[k.toLowerCase()] = v;
    }
    if (payload) {
      normalizedHeaders['content-type'] = 'application/json';
      normalizedHeaders['content-length'] = String(payload.length);
    }
    req.headers = normalizedHeaders;

    const res = new http.ServerResponse(req);
    const chunks = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.assignSocket(socket);
    res.write = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      if (typeof cb === 'function') cb();
      return true;
    };
    res.end = (chunk, encoding, cb) => {
      if (chunk) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
      }
      const raw = Buffer.concat(chunks).toString('utf8');
      // Strip HTTP response header prefix if ServerResponse serialized headers onto socket buffer
      const separatorIdx = raw.indexOf('\r\n\r\n');
      const bodyText =
        raw.startsWith('HTTP/1.') && separatorIdx !== -1 ? raw.slice(separatorIdx + 4) : raw;

      let parsed = null;
      try {
        parsed = JSON.parse(bodyText);
      } catch {
        parsed = bodyText;
      }

      if (typeof cb === 'function') cb();
      res.emit('finish');
      resolve({
        statusCode: res.statusCode,
        headers: res.getHeaders(),
        body: parsed,
      });
      return res;
    };

    if (payload) {
      req.push(payload);
    }
    req.push(null);

    app.handle(req, res, (err) => {
      if (err) reject(err);
      else origWrite && origEnd;
    });
  });
}

async function runTests() {
  // 1. Vercel configuration validation
  {
    const vercelConfigPath = path.resolve(__dirname, 'vercel.json');
    assert.strictEqual(fs.existsSync(vercelConfigPath), true, 'backend/vercel.json must exist');
    const vercelConfig = JSON.parse(fs.readFileSync(vercelConfigPath, 'utf8'));

    assert(Array.isArray(vercelConfig.rewrites), 'vercel.json must define rewrites');
    assert(
      vercelConfig.rewrites.some(
        (r) => r.source === '/(.*)' && r.destination === '/api/index.js'
      ),
      'vercel.json must rewrite all routes to /api/index.js'
    );
    assert(vercelConfig.functions && vercelConfig.functions['api/index.js']);
    assert.strictEqual(vercelConfig.builds, undefined, 'vercel.json must not mix deprecated builds');
    console.log('1. Vercel configuration validation: PASS');
  }

  // 2. Serverless app initialization does NOT bind a listening port on import
  let app;
  let apiHandler;
  {
    const origConnect = mongoose.connect;
    const origListen = net.Server.prototype.listen;
    const origEnv = {
      VERCEL: process.env.VERCEL,
      MONGO_URI: process.env.MONGO_URI,
      MONGODB_URI: process.env.MONGODB_URI,
    };

    let listenCalls = 0;
    net.Server.prototype.listen = function (...args) {
      listenCalls += 1;
      return origListen.apply(this, args);
    };

    // Stub mongoose.connect and point MONGO_URI at a synthetic address so test never opens a real DB socket
    mongoose.connect = async () => mongoose.connection;
    process.env.VERCEL = '1';
    process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/projectlens_serverless_test';
    resetMongoCache();

    try {
      delete require.cache[require.resolve('./index')];
      delete require.cache[require.resolve('./api/index')];

      app = require('./index');
      apiHandler = require('./api/index');
      await Promise.resolve();

      assert.strictEqual(typeof app, 'function', 'index.js must export the Express app');
      assert.strictEqual(typeof app.use, 'function', 'Exported app must be an Express instance');
      assert.strictEqual(apiHandler, app, 'api/index.js must export the Express app from index.js');
      assert.strictEqual(listenCalls, 0, 'Importing app in serverless runtime must NOT call app.listen()');
    } finally {
      net.Server.prototype.listen = origListen;
      mongoose.connect = origConnect;
      if (origEnv.VERCEL === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = origEnv.VERCEL;
      if (origEnv.MONGO_URI === undefined) delete process.env.MONGO_URI;
      else process.env.MONGO_URI = origEnv.MONGO_URI;
      resetMongoCache();
    }
    console.log('2. Serverless app initialization without app.listen(): PASS');
  }

  // 3. All existing API route registrations and CORS preflight work through exported Express app
  {
    const health = await requestApp(app, { method: 'GET', urlPath: '/' });
    assert.strictEqual(health.statusCode, 200);
    assert.strictEqual(health.body, 'ProjectLens API is running...');

    const corsPreflight = await requestApp(app, {
      method: 'OPTIONS',
      urlPath: '/api/projects/analyze',
      headers: {
        Origin: 'https://projectlens.example.vercel.app',
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'Content-Type, Authorization',
      },
    });
    assert([200, 204].includes(corsPreflight.statusCode));
    assert(corsPreflight.headers['access-control-allow-origin']);

    // Public auth routes respond cleanly with validation errors (proving routes are mounted)
    const regBad = await requestApp(app, { method: 'POST', urlPath: '/api/auth/register', body: {} });
    assert.strictEqual(regBad.statusCode, 400);

    const loginBad = await requestApp(app, { method: 'POST', urlPath: '/api/auth/login', body: {} });
    assert.strictEqual(loginBad.statusCode, 400);

    const googleBad = await requestApp(app, { method: 'POST', urlPath: '/api/auth/google', body: {} });
    assert.strictEqual(googleBad.statusCode, 400);

    // Protected auth & project routes enforce authentication (401 without token)
    const protectedEndpoints = [
      { method: 'GET', urlPath: '/api/auth/me' },
      { method: 'POST', urlPath: '/api/projects/analyze', body: { githubUrl: 'https://github.com/a/b' } },
      { method: 'GET', urlPath: '/api/projects' },
      { method: 'GET', urlPath: '/api/projects/66f1a2b3c4d5e6f708091011' },
      { method: 'DELETE', urlPath: '/api/projects/66f1a2b3c4d5e6f708091011' },
    ];

    for (const ep of protectedEndpoints) {
      const resp = await requestApp(app, ep);
      assert.strictEqual(
        resp.statusCode,
        401,
        `Expected 401 on unauthenticated ${ep.method} ${ep.urlPath}, got ${resp.statusCode}`
      );
      assert.strictEqual(resp.body.success, false);
    }
    console.log('3. Existing API routes (/api/auth/*, /api/projects/*, /) and CORS verified: PASS');
  }

  // 4. MongoDB connection caching and cold-start readiness (no premature 503 while connecting)
  {
    resetMongoCache();
    let connectCalls = 0;
    let resolveConnect;
    const fakeMongoose = {
      connection: { readyState: 2 }, // Simulates cold-start in-flight "connecting" state
      connect: () => {
        connectCalls += 1;
        return new Promise((resolve) => {
          resolveConnect = () => {
            fakeMongoose.connection.readyState = 1;
            resolve(fakeMongoose.connection);
          };
        });
      },
    };

    const makeMockRes = () => ({
      statusCode: 200,
      payload: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(body) {
        this.payload = body;
        return this;
      },
    });

    const res1 = makeMockRes();
    const res2 = makeMockRes();

    // Two concurrent cold-start requests wait on the single cached promise
    const p1 = ensureDbConnected(res1, {
      mongooseInstance: fakeMongoose,
      mongoUri: 'mongodb+srv://user:pass@cluster.example.invalid/projectlens',
    });
    const p2 = ensureDbConnected(res2, {
      mongooseInstance: fakeMongoose,
      mongoUri: 'mongodb+srv://user:pass@cluster.example.invalid/projectlens',
    });

    await Promise.resolve();
    assert.strictEqual(connectCalls, 1, 'Concurrent cold-start calls must share a single connect promise');
    resolveConnect();

    const [ok1, ok2] = await Promise.all([p1, p2]);
    assert.strictEqual(ok1, true);
    assert.strictEqual(ok2, true);
    assert.strictEqual(res1.statusCode, 200);
    assert.strictEqual(res2.statusCode, 200);

    // Warm invocation reuses active connection with zero additional connect calls
    const res3 = makeMockRes();
    const ok3 = await ensureDbConnected(res3, {
      mongooseInstance: fakeMongoose,
      mongoUri: 'mongodb+srv://user:pass@cluster.example.invalid/projectlens',
    });
    assert.strictEqual(ok3, true);
    assert.strictEqual(connectCalls, 1, 'Warm invocation must reuse existing connection');

    // Actual connection failure clears cache and returns safe 503
    resetMongoCache();
    const failingMongoose = {
      connection: { readyState: 0 },
      connect: async () => {
        throw new Error('Authentication failed');
      },
    };
    const resFail = makeMockRes();
    const okFail = await ensureDbConnected(resFail, {
      mongooseInstance: failingMongoose,
      mongoUri: 'mongodb+srv://user:pass@cluster.example.invalid/projectlens',
    });
    assert.strictEqual(okFail, false);
    assert.strictEqual(resFail.statusCode, 503);
    assert.strictEqual(resFail.payload.error, DB_UNAVAILABLE_MESSAGE);

    // Disconnect after warm success triggers fresh reconnect on next call
    fakeMongoose.connection.readyState = 0;
    const resReconnect = makeMockRes();
    const pReconnect = ensureDbConnected(resReconnect, {
      mongooseInstance: fakeMongoose,
      mongoUri: 'mongodb+srv://user:pass@cluster.example.invalid/projectlens',
    });
    await Promise.resolve();
    assert.strictEqual(connectCalls, 2);
    resolveConnect();
    assert.strictEqual(await pReconnect, true);

    resetMongoCache();
    console.log('4. MongoDB cached connection reuse and cold-start readiness: PASS');
  }

  // 5. Production JWT_SECRET enforcement (no dev fallback in production/Vercel)
  {
    const savedEnv = {
      NODE_ENV: process.env.NODE_ENV,
      VERCEL: process.env.VERCEL,
      VERCEL_ENV: process.env.VERCEL_ENV,
      JWT_SECRET: process.env.JWT_SECRET,
    };

    try {
      process.env.NODE_ENV = 'production';
      delete process.env.VERCEL;
      delete process.env.VERCEL_ENV;
      delete process.env.JWT_SECRET;

      assert.strictEqual(isProductionRuntime(), true);
      assert.throws(() => getJwtSecret(), (err) => err.code === 'JWT_SECRET_MISSING');

      process.env.JWT_SECRET = 'your_strong_random_jwt_secret_here';
      assert.throws(() => getJwtSecret(), (err) => err.code === 'JWT_SECRET_MISSING');

      process.env.JWT_SECRET = 'synthetic_production_jwt_secret_value_for_unit_test_only';
      assert.strictEqual(
        getJwtSecret(),
        'synthetic_production_jwt_secret_value_for_unit_test_only'
      );

      // Missing JWT_SECRET in authMiddleware returns HTTP 500 rather than using dev fallback
      delete process.env.JWT_SECRET;
      const { protect } = require('./middleware/authMiddleware');
      const mockRes = {
        statusCode: 200,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(data) {
          this.body = data;
          return this;
        },
      };
      await protect({ headers: { authorization: 'Bearer some.jwt.token' } }, mockRes, () => {});
      assert.strictEqual(mockRes.statusCode, 500);
      assert.strictEqual(mockRes.body.success, false);
    } finally {
      for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
    console.log('5. Production JWT_SECRET enforcement verified: PASS');
  }

  console.log('ALL SERVERLESS DEPLOYMENT TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
