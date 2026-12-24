/**
 * VisaPay Flow - API Payment Flow & Authorization Integration Tests
 * Executes in-process tests against Express app without requiring external TCP network binding.
 */

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const app = require('../server');

/**
 * Execute an in-process HTTP request against Express application.
 */
function request(app, { method = 'GET', path = '/', body = null, headers = {} }) {
  return new Promise((resolve, reject) => {
    const req = new EventEmitter();
    req.method = method.toUpperCase();
    req.url = path;
    req.originalUrl = path;
    req.headers = {
      'content-type': 'application/json',
      ...headers
    };
    req.body = body !== null ? body : {};

    const resHeaders = {};
    const res = {
      statusCode: 200,
      setHeader(k, v) { resHeaders[k.toLowerCase()] = v; },
      getHeader(k) { return resHeaders[k.toLowerCase()]; },
      status(code) { this.statusCode = code; return this; },
      json(data) {
        this.setHeader('content-type', 'application/json');
        resolve({ status: this.statusCode, headers: resHeaders, body: data });
      },
      send(data) {
        resolve({ status: this.statusCode, headers: resHeaders, body: data });
      },
      sendStatus(code) {
        this.statusCode = code;
        resolve({ status: code, headers: resHeaders, body: '' });
      },
      on() {},
      emit() {}
    };

    try {
      app.handle(req, res);
    } catch (err) {
      reject(err);
    }
  });
}

describe('Backend Payment Service REST API', () => {

  describe('GET /api/v1/health', () => {
    it('should return UP status and telemetry', async () => {
      const res = await request(app, { method: 'GET', path: '/api/v1/health' });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.status, 'UP');
      assert.strictEqual(res.body.service, 'VisaPay Flow Payment Service');
      assert.ok(res.body.uptimeSeconds >= 0);
    });
  });

  describe('POST /api/v1/tokenize', () => {
    it('should successfully tokenize a valid Visa card', async () => {
      const payload = {
        cardNumber: '4000123456789017',
        cardholderName: 'Jane Doe',
        expiry: '12/28',
        cvv: '123'
      };

      const res = await request(app, { method: 'POST', path: '/api/v1/tokenize', body: payload });
      assert.strictEqual(res.status, 201);
      assert.strictEqual(res.body.success, true);
      assert.match(res.body.token, /^tok_visa_[0-9a-f]{32}$/);
      assert.strictEqual(res.body.cardSummary.brand, 'Visa');
      assert.strictEqual(res.body.cardSummary.last4, '9017');
      assert.strictEqual(res.body.cardSummary.maskedPan, '•••• •••• •••• 9017');
    });

    it('should return 400 when Luhn checksum fails', async () => {
      const payload = {
        cardNumber: '4000123456789010', // Invalid Luhn
        cardholderName: 'Jane Doe',
        expiry: '12/28',
        cvv: '123'
      };

      const res = await request(app, { method: 'POST', path: '/api/v1/tokenize', body: payload });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.match(res.body.error, /Luhn checksum/);
      assert.strictEqual(res.body.field, 'cardNumber');
    });

    it('should return 400 when card is expired', async () => {
      const payload = {
        cardNumber: '4000123456789017',
        cardholderName: 'Jane Doe',
        expiry: '01/20', // Expired
        cvv: '123'
      };

      const res = await request(app, { method: 'POST', path: '/api/v1/tokenize', body: payload });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.body.success, false);
      assert.match(res.body.error, /expired/i);
    });
  });

  describe('POST /api/v1/authorize', () => {
    let validToken;

    before(async () => {
      // Generate a fresh token for authorization tests
      const tokRes = await request(app, {
        method: 'POST',
        path: '/api/v1/tokenize',
        body: {
          cardNumber: '4242424242424242',
          cardholderName: 'Marcus Sterling',
          expiry: '11/29',
          cvv: '456'
        }
      });
      validToken = tokRes.body.token;
    });

    it('should authorize a valid payment request and return receipt and telemetry', async () => {
      const payload = {
        token: validToken,
        amountCents: 14999,
        currency: 'USD',
        idempotencyKey: 'idemp_test_auth_001',
        customerEmail: 'marcus@example.com'
      };

      const res = await request(app, { method: 'POST', path: '/api/v1/authorize', body: payload });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.status, 'AUTHORIZED');
      assert.match(res.body.authCode, /^AUTH-\d{6}$/);
      assert.match(res.body.transactionId, /^txn_[0-9a-f]{16}$/);
      assert.strictEqual(res.body.isIdempotencyReplay, false);
      assert.ok(res.body.telemetry.latencyMs > 0);
      assert.ok(res.body.receipt.receiptNumber.startsWith('REC-'));
      assert.strictEqual(res.body.receipt.financials.totalCents, 14999);
    });

    it('should enforce idempotency and return cached replay without re-charging', async () => {
      const payload = {
        token: validToken,
        amountCents: 14999,
        currency: 'USD',
        idempotencyKey: 'idemp_test_auth_001', // Exact same key
        customerEmail: 'marcus@example.com'
      };

      const res = await request(app, { method: 'POST', path: '/api/v1/authorize', body: payload });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.headers['x-idempotency-replay'], 'true');
      assert.strictEqual(res.body.isIdempotencyReplay, true);
      assert.match(res.body.message, /replayed/i);
    });

    it('should reject payment with invalid or missing token', async () => {
      const res = await request(app, {
        method: 'POST',
        path: '/api/v1/authorize',
        body: {
          token: 'tok_visa_nonexistent_12345',
          amountCents: 5000,
          currency: 'USD'
        }
      });
      assert.strictEqual(res.status, 404);
      assert.match(res.body.error, /Token not found/);
    });

    it('should reject invalid amount or unsupported currency', async () => {
      const res1 = await request(app, {
        method: 'POST',
        path: '/api/v1/authorize',
        body: {
          token: validToken,
          amountCents: -1000,
          currency: 'USD'
        }
      });
      assert.strictEqual(res1.status, 400);

      const res2 = await request(app, {
        method: 'POST',
        path: '/api/v1/authorize',
        body: {
          token: validToken,
          amountCents: 5000,
          currency: 'INVALID_CURR'
        }
      });
      assert.strictEqual(res2.status, 400);
    });

    it('should simulate fraud risk threshold for high amount (> 10,000)', async () => {
      const tokRes = await request(app, {
        method: 'POST',
        path: '/api/v1/tokenize',
        body: {
          cardNumber: '4000123456789017',
          cardholderName: 'Viktor HighValue',
          expiry: '12/28',
          cvv: '123'
        }
      });
      const tok = tokRes.body.token;

      const res = await request(app, {
        method: 'POST',
        path: '/api/v1/authorize',
        body: {
          token: tok,
          amountCents: 1500000,
          currency: 'USD',
          idempotencyKey: `idemp_high_${Date.now()}`
        }
      });

      assert.strictEqual(res.status, 202);
      assert.strictEqual(res.body.status, 'FLAGGED_REVIEW');
      assert.strictEqual(res.body.telemetry.riskLevel, 'HIGH');
      assert.ok(res.body.telemetry.fraudRiskScore >= 0.75);
    });

    it('should simulate bank decline when test CVV is 000', async () => {
      const tokRes = await request(app, {
        method: 'POST',
        path: '/api/v1/tokenize',
        body: {
          cardNumber: '4000123456789017',
          cardholderName: 'Test Decline User',
          expiry: '12/28',
          cvv: '000' // Decline test trigger
        }
      });
      const tok = tokRes.body.token;

      const res = await request(app, {
        method: 'POST',
        path: '/api/v1/authorize',
        body: {
          token: tok,
          amountCents: 5000,
          currency: 'USD',
          idempotencyKey: `idemp_decline_${Date.now()}`
        }
      });

      assert.strictEqual(res.status, 402);
      assert.strictEqual(res.body.status, 'DECLINED');
      assert.strictEqual(res.body.declineReason, 'CARD_DECLINED_BY_ISSUING_BANK');
    });
  });

  describe('GET /api/v1/transactions', () => {
    it('should return paginated transaction history and analytics', async () => {
      const res = await request(app, { method: 'GET', path: '/api/v1/transactions?page=1&limit=3' });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.strictEqual(res.body.data.transactions.length, 3);
      assert.strictEqual(res.body.data.pagination.page, 1);
      assert.strictEqual(res.body.data.pagination.limit, 3);
      assert.ok(res.body.data.pagination.totalRecords >= 6);
      assert.ok(res.body.data.metrics.totalTransactions >= 6);
    });

    it('should filter transactions by status', async () => {
      const res = await request(app, { method: 'GET', path: '/api/v1/transactions?status=AUTHORIZED' });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      res.body.data.transactions.forEach(t => {
        assert.strictEqual(t.status, 'AUTHORIZED');
      });
    });

    it('should search transactions by keyword', async () => {
      const res = await request(app, { method: 'GET', path: '/api/v1/transactions?search=Eleanor' });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.success, true);
      assert.ok(res.body.data.transactions.length >= 1);
      assert.strictEqual(res.body.data.transactions[0].cardholderName, 'Eleanor Vance');
    });
  });
});
