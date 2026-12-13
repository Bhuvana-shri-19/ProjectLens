const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const {
  connectToDatabase,
  getMongoConfig,
  formatSafeMongoError,
} = require('./utils/dbHelper');

const app = express();
const PORT = process.env.PORT || 5000;
const isServerlessRuntime = Boolean(process.env.VERCEL || process.env.VERCEL_ENV);

// Middleware — CORS open to all origins (public API) with authorization header support
app.use(
  cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);
app.use(express.json());

// Routes
const authRoutes = require('./routes/authRoutes');
const projectRoutes = require('./routes/projectRoutes');

app.use('/api/auth', authRoutes);
app.use('/api/projects', projectRoutes);

app.get('/', (req, res) => {
  res.send('ProjectLens API is running...');
});

// Database Connection (cached promise reused across serverless invocations)
const mongoConfig = getMongoConfig();

if (!mongoConfig.hasExplicitEnv) {
  if (isServerlessRuntime || process.env.NODE_ENV === 'production') {
    console.warn('Warning: Neither MONGO_URI nor MONGODB_URI is set in production environment.');
  } else {
    console.log(
      'Notice: Neither MONGO_URI nor MONGODB_URI is explicitly set in .env. Falling back to local MongoDB.'
    );
  }
} else if (mongoConfig.uri) {
  try {
    const parsedUri = new URL(mongoConfig.uri);
    console.log(
      `[MongoDB Config] source=${mongoConfig.source} | protocol=${parsedUri.protocol} | host=${parsedUri.host} | db=${parsedUri.pathname || '/'} | hasCredentials=${Boolean(parsedUri.username && parsedUri.password)}`
    );
  } catch {
    console.warn(`[MongoDB Config] source=${mongoConfig.source} | invalid URI format`);
  }
}

if (!mongoose.connection._projectlensListenersAttached) {
  mongoose.connection.on('error', (err) => {
    console.error('MongoDB connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('MongoDB disconnected');
  });

  mongoose.connection._projectlensListenersAttached = true;
}

if (mongoConfig.uri) {
  connectToDatabase({ mongoUri: mongoConfig.uri })
    .then(() => {
      console.log('MongoDB connected successfully');
    })
    .catch((err) => {
      console.error('MongoDB Connection Warning:', formatSafeMongoError(err));
    });
}

if (require.main === module && !isServerlessRuntime) {
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server is running on port ${PORT}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully');
    server.close(() => {
      Promise.resolve(mongoose.connection.close(false)).finally(() => {
        process.exit(0);
      });
    });
  });
}

module.exports = app;
