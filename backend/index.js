const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 5000;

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

// Database Connection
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

const rawMongoEnv = process.env.MONGO_URI || process.env.MONGODB_URI || '';
const mongoEnvSource = process.env.MONGO_URI
  ? 'MONGO_URI'
  : process.env.MONGODB_URI
  ? 'MONGODB_URI'
  : 'local-fallback';
const mongoURI = normalizeMongoUri(rawMongoEnv) || 'mongodb://localhost:27017/projectlens';

if (!process.env.MONGO_URI && !process.env.MONGODB_URI) {
  console.log('Notice: Neither MONGO_URI nor MONGODB_URI is explicitly set in .env. Falling back to local MongoDB.');
} else {
  try {
    const parsedUri = new URL(mongoURI);
    console.log(
      `[MongoDB Config] source=${mongoEnvSource} | protocol=${parsedUri.protocol} | host=${parsedUri.host} | db=${parsedUri.pathname || '/'} | hasCredentials=${Boolean(parsedUri.username && parsedUri.password)}`
    );
  } catch {
    console.warn(`[MongoDB Config] source=${mongoEnvSource} | invalid URI format`);
  }
}

mongoose.connection.on('error', (err) => {
  console.error('MongoDB connection error:', err.message);
});

mongoose.connection.on('disconnected', () => {
  console.warn('MongoDB disconnected');
});

if (mongoURI) {
  mongoose
    .connect(mongoURI, {
      serverSelectionTimeoutMS: 5000,
    })
    .then(() => {
      console.log('MongoDB connected successfully');
    })
    .catch((err) => {
      if (err.code === 8000 || /bad auth|authentication failed/i.test(err.message || '')) {
        console.error(
          'MongoDB Connection Warning: Authentication failed (AtlasError code 8000). Verify the database username and password in MongoDB Atlas -> Database Access match MONGO_URI in backend/.env (and URL-encode special characters in the password).'
        );
      } else {
        console.error(
          'MongoDB Connection Warning:',
          err.message || 'Failed to connect to MongoDB cluster. Set MONGO_URI in backend/.env.'
        );
      }
    });
}

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server is running on port ${PORT}`);
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('SIGTERM received, shutting down gracefully');
  server.close(() => {
    mongoose.connection.close(false, () => {
      process.exit(0);
    });
  });
});
