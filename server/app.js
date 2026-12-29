// Keep this first. It loads .env and validates it before any other module reads it.
const { env } = require('./config/env');

const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');

const { logger, createRequestLogger } = require('./config/logger');
const errorHandler = require('./middleware/errorHandler');
const requireDatabase = require('./middleware/requireDatabase');
const { generalLimiter, authLimiter } = require('./middleware/rateLimiters');

// Route imports
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const loanRoutes = require('./routes/loanRoutes');
const customerRoutes = require('./routes/customerRoutes');

// Initialize Express
const app = express();

// ─── Logging ──────────────────────────────────────────────
app.use(createRequestLogger(logger));

// ─── Security Middleware ──────────────────────────────────
app.use(helmet());

app.use('/api', generalLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// ─── Body Parsing ─────────────────────────────────────────
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cookieParser());

// ─── CORS ─────────────────────────────────────────────────
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// Health check. It comes before the database check because it reports whether the
// process is running, not whether the database is available.
app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Loan Management API is running',
    timestamp: new Date().toISOString(),
    environment: env.NODE_ENV,
  });
});

// ─── API Routes ───────────────────────────────────────────
app.use('/api', requireDatabase);
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/loans', loanRoutes);
app.use('/api/customers', customerRoutes);

// ─── Serve Frontend in Production ─────────────────────────
if (env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../client/dist')));
  app.get('/', (req, res) => {
    res.send('API running');
  });
}

// ─── 404 Handler ──────────────────────────────────────────
app.all('*', (req, res) => {
  res.status(404).json({
    status: 'fail',
    message: `Route ${req.originalUrl} not found`,
  });
});

// ─── Error Handler ────────────────────────────────────────
app.use(errorHandler);

module.exports = app;
