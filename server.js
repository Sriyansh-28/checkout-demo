/**
 * VisaPay Flow - Production Backend Payment Service & Static Host
 * Express.js REST API providing tokenization, authorization, fraud checks, and transaction logs.
 */

const express = require('express');
const path = require('path');
const tokenService = require('./src/services/tokenService');
const paymentService = require('./src/services/paymentService');
const transactionStore = require('./src/services/transactionStore');

const app = express();
const PORT = process.env.PORT || 3000;

// Security & Parsing Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Lightweight CORS and security headers
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Telemetry request logger
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (process.env.NODE_ENV !== 'test') {
      console.log(`[API] ${req.method} ${req.originalUrl} ${res.statusCode} (${duration}ms)`);
    }
  });
  next();
});

// Serve frontend static assets
app.use(express.static(path.join(__dirname, 'public')));

/* ==========================================================================
   REST API Endpoints (/api/v1)
   ========================================================================== */

/**
 * Health Check Endpoint
 * GET /api/v1/health
 */
app.get('/api/v1/health', (req, res) => {
  res.status(200).json({
    status: 'UP',
    service: 'VisaPay Flow Payment Service',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime())
  });
});

/**
 * Card Tokenization Endpoint
 * POST /api/v1/tokenize
 * Converts raw PAN, expiry, and CVV into a secure single-use or customer token.
 */
app.post('/api/v1/tokenize', (req, res) => {
  try {
    const result = tokenService.tokenize(req.body);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        error: result.error,
        field: result.field || null
      });
    }

    return res.status(201).json({
      success: true,
      token: result.token,
      cardSummary: result.cardSummary,
      message: 'Card successfully tokenized with Visa secure token engine.'
    });
  } catch (err) {
    console.error('Tokenize error:', err);
    return res.status(500).json({
      success: false,
      error: 'Internal tokenization service error.'
    });
  }
});

/**
 * Payment Authorization Endpoint
 * POST /api/v1/authorize
 * Validates token, enforces idempotency, evaluates fraud score, returns transaction telemetry and receipt.
 */
app.post('/api/v1/authorize', async (req, res) => {
  try {
    // Extract idempotency key from headers if not in payload
    const idempotencyKey = req.body.idempotencyKey || req.headers['idempotency-key'];
    const payload = {
      ...req.body,
      idempotencyKey
    };

    const result = await paymentService.authorize(payload);

    if (result.isIdempotencyReplay) {
      res.setHeader('X-Idempotency-Replay', 'true');
    }

    return res.status(result.statusCode).json(result.body);
  } catch (err) {
    console.error('Authorize error:', err);
    return res.status(500).json({
      success: false,
      error: 'Internal payment authorization service error.'
    });
  }
});

/**
 * Transaction History Endpoint
 * GET /api/v1/transactions
 * Returns paginated transaction logs with search, status filtering, and metrics.
 */
app.get('/api/v1/transactions', (req, res) => {
  try {
    const { page, limit, status, search } = req.query;
    const data = transactionStore.query({ page, limit, status, search });
    return res.status(200).json({
      success: true,
      data
    });
  } catch (err) {
    console.error('Transactions query error:', err);
    return res.status(500).json({
      success: false,
      error: 'Internal transaction store query error.'
    });
  }
});

// Centralized 404 handler for API routes
app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    error: `API endpoint '${req.originalUrl}' not found.`
  });
});

// Fallback to index.html for SPA-style routing if needed
app.use((req, res, next) => {
  if (req.method === 'GET' && !req.path.startsWith('/api')) {
    return res.sendFile(path.join(__dirname, 'public', 'index.html'));
  }
  next();
});

// Centralized error handler
app.use((err, req, res, _next) => {
  // Errors about an unreadable request carry the raw body, which can hold a card number.
  // Answer them, but never log them.
  if (err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ success: false, error: 'The request could not be read.' });
  }
  console.error('Unhandled server error:', err);
  res.status(500).json({
    success: false,
    error: 'Internal server error occurred.'
  });
});

// Start listener only when run directly
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`VisaPay Flow Server listening on http://localhost:${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`Ready for cross-platform accessible digital checkout`);
    console.log(`=======================================================`);
  });
}

module.exports = app;
