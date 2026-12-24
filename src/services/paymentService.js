/**
 * VisaPay Flow - Payment Authorization & Fraud Engine Service
 * Handles authorization requests, idempotency enforcement, fraud risk assessment, and receipt generation.
 */

const crypto = require('crypto');
const tokenService = require('./tokenService');
const transactionStore = require('./transactionStore');
const { isSupportedCurrency, isWholeCents, convertUsdCents, formatCents } = require('../money');

// Limits are set in US cents and converted before they are compared with an amount.
const HIGH_VALUE_USD_CENTS = 1000000; // $10,000
const MODERATE_VALUE_USD_CENTS = 300000; // $3,000

/** Time spent on this server since startedAt, in milliseconds with three decimals. */
function msSince(startedAt) {
  return Math.round((performance.now() - startedAt) * 1000) / 1000;
}

class PaymentService {
  constructor() {
    // Track recent request timestamps by IP/token for velocity checks
    this.velocityTracker = new Map();
  }

  /**
   * Evaluate fraud risk based on transaction parameters.
   * @param {object} params
   * @param {number} params.amountCents
   * @param {string} params.currency
   * @param {object} params.cardData
   * @returns {{ score: number, level: string, flags: string[] }}
   */
  evaluateFraudRisk({ amountCents, currency, cardData }) {
    let score = 0.05; // Base low risk
    const flags = [];

    // Amount thresholds
    if (amountCents > convertUsdCents(HIGH_VALUE_USD_CENTS, currency)) {
      score += 0.75;
      flags.push('HIGH_VALUE_TRANSACTION_THRESHOLD');
    } else if (amountCents > convertUsdCents(MODERATE_VALUE_USD_CENTS, currency)) {
      score += 0.25;
      flags.push('MODERATE_VALUE_TRANSACTION');
    }

    // Test card decline triggers
    if (cardData.simulateDecline) {
      score = 0.99;
      flags.push('SIMULATED_TEST_DECLINE_RULE_TRIGGERED');
    }

    // Velocity checks on fingerprint
    const fp = cardData.fingerprint;
    const now = Date.now();
    const timestamps = this.velocityTracker.get(fp) || [];
    const recentHits = timestamps.filter(t => now - t < 60000); // within last 1 min
    recentHits.push(now);
    this.velocityTracker.set(fp, recentHits);

    if (recentHits.length > 5) {
      score += 0.50;
      flags.push('RAPID_VELOCITY_ANOMALY');
    }

    // Normalize score 0.0 to 1.0
    score = Math.min(1.0, Math.max(0.01, parseFloat(score.toFixed(2))));

    let level = 'LOW';
    if (score >= 0.75) {
      level = 'HIGH';
    } else if (score >= 0.40) {
      level = 'MEDIUM';
    }

    return { score, level, flags };
  }

  /**
   * Authorize a payment transaction.
   * @param {object} payload
   * @param {string} payload.token
   * @param {number} payload.amountCents - Whole cents: 14999 is $149.99
   * @param {string} payload.currency
   * @param {string} [payload.idempotencyKey]
   * @param {string} [payload.customerEmail]
   * @param {object} [payload.billingAddress]
   * @param {Array} [payload.items]
   * @returns {Promise<object>}
   */
  async authorize(payload) {
    const startedAt = performance.now();

    if (!payload || typeof payload !== 'object') {
      return {
        statusCode: 400,
        body: { error: 'Invalid payload: request body must be an object.' }
      };
    }

    const { token, amountCents, currency, idempotencyKey, customerEmail, billingAddress, items } = payload;

    // 1. Idempotency Key Validation & Replay Check
    if (idempotencyKey) {
      const existingTx = transactionStore.findByIdempotencyKey(idempotencyKey);
      if (existingTx) {
        return {
          statusCode: 200,
          isIdempotencyReplay: true,
          body: {
            success: existingTx.status === 'AUTHORIZED',
            status: existingTx.status,
            declineReason: existingTx.declineReason,
            transactionId: existingTx.transactionId,
            authCode: existingTx.authCode,
            idempotencyKey: existingTx.idempotencyKey,
            isIdempotencyReplay: true,
            telemetry: {
              latencyMs: msSince(startedAt),
              fraudRiskScore: existingTx.fraudRiskScore,
              riskLevel: existingTx.riskLevel,
              networkRrn: existingTx.networkRrn
            },
            receipt: existingTx.receipt,
            message: 'Transaction replayed from existing idempotency record.'
          }
        };
      }
    }

    // 2. Validate Token
    if (!token || typeof token !== 'string') {
      return {
        statusCode: 400,
        body: { error: 'Payment token is required.', field: 'token' }
      };
    }

    const cardRecord = tokenService.getToken(token);
    if (!cardRecord) {
      return {
        statusCode: 404,
        body: { error: 'Token not found or expired. Please re-enter card details.', field: 'token' }
      };
    }

    // 3. Validate Amount
    if (!isWholeCents(amountCents)) {
      return {
        statusCode: 400,
        body: { error: 'amountCents must be a whole number of cents greater than 0. For $149.99, send 14999.', field: 'amountCents' }
      };
    }

    // 4. Validate Currency
    if (!currency || !isSupportedCurrency(currency)) {
      return {
        statusCode: 400,
        body: { error: `Unsupported currency '${currency}'. Supported: USD, EUR, GBP, INR.`, field: 'currency' }
      };
    }

    const normCurrency = currency.toUpperCase();

    // 5. Fraud & Risk Evaluation
    const riskAnalysis = this.evaluateFraudRisk({
      amountCents,
      currency: normCurrency,
      cardData: cardRecord
    });

    // Determine status
    let status = 'AUTHORIZED';
    let authCode = `AUTH-${Math.floor(100000 + Math.random() * 900000)}`;
    let declineReason = null;

    if (riskAnalysis.flags.includes('SIMULATED_TEST_DECLINE_RULE_TRIGGERED')) {
      status = 'DECLINED';
      authCode = 'AUTH-DECLINED';
      declineReason = 'CARD_DECLINED_BY_ISSUING_BANK';
    } else if (riskAnalysis.score >= 0.75 || riskAnalysis.flags.includes('HIGH_VALUE_TRANSACTION_THRESHOLD')) {
      status = 'FLAGGED_REVIEW';
      authCode = 'AUTH-FLAGGED';
      declineReason = 'SUSPECTED_FRAUD_HEURISTIC_TRIGGERED';
    }

    // Telemetry & References
    const networkRrn = String(Math.floor(100000000000 + Math.random() * 900000000000));
    const transactionId = `txn_${crypto.randomBytes(8).toString('hex')}`;
    const timestamp = new Date().toISOString();
    const latencyMs = msSince(startedAt);

    // Digital Receipt Generation
    const formattedTotal = formatCents(amountCents, normCurrency);
    const receipt = {
      receiptNumber: `REC-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`,
      merchant: {
        name: 'VisaPay Flow Digital Network',
        merchantId: 'MID-VISAPAY-8820',
        terminalId: 'TID-ONLINE-01',
        supportEmail: 'support@visapayflow.network'
      },
      paymentDetails: {
        transactionId,
        authCode,
        status,
        timestamp,
        cardBrand: cardRecord.brand,
        cardLast4: cardRecord.last4,
        maskedPan: cardRecord.maskedPan,
        cardholderName: cardRecord.cardholderName,
        networkRrn
      },
      billing: {
        customerEmail: customerEmail || 'guest.checkout@visapayflow.network',
        address: billingAddress || {
          street: '123 Market Street',
          city: 'San Francisco',
          state: 'CA',
          postalCode: '94105',
          country: 'US'
        }
      },
      financials: {
        subtotalCents: amountCents,
        processingFeeCents: 0,
        taxCents: 0,
        totalCents: amountCents,
        currency: normCurrency,
        formattedTotal
      },
      items: items && items.length > 0 ? items : [
        { id: 'item_standard', name: 'Digital Service Checkout', quantity: 1, unitPriceCents: amountCents }
      ]
    };

    // Store in transaction ledger
    const txRecord = {
      transactionId,
      authCode,
      token,
      brand: cardRecord.brand,
      last4: cardRecord.last4,
      maskedPan: cardRecord.maskedPan,
      cardholderName: cardRecord.cardholderName,
      amountCents,
      currency: normCurrency,
      status,
      declineReason,
      riskLevel: riskAnalysis.level,
      fraudRiskScore: riskAnalysis.score,
      latencyMs,
      idempotencyKey: idempotencyKey || null,
      customerEmail: customerEmail || 'guest@visapayflow.network',
      items: receipt.items,
      timestamp,
      networkRrn,
      settlementStatus: status === 'AUTHORIZED' ? 'SETTLED' : (status === 'FLAGGED_REVIEW' ? 'UNDER_REVIEW' : 'FAILED'),
      receipt
    };

    transactionStore.add(txRecord);

    const isSuccess = status === 'AUTHORIZED';
    return {
      statusCode: isSuccess ? 200 : (status === 'FLAGGED_REVIEW' ? 202 : 402),
      body: {
        success: isSuccess,
        status,
        declineReason,
        transactionId,
        authCode,
        idempotencyKey: idempotencyKey || null,
        isIdempotencyReplay: false,
        telemetry: {
          latencyMs,
          fraudRiskScore: riskAnalysis.score,
          riskLevel: riskAnalysis.level,
          networkRrn,
          flags: riskAnalysis.flags
        },
        receipt,
        message: isSuccess
          ? 'Payment authorized successfully by Visa network.'
          : (status === 'FLAGGED_REVIEW'
            ? 'Payment flagged for risk review.'
            : 'Payment authorization declined by issuing bank.')
      }
    };
  }
}

module.exports = new PaymentService();
