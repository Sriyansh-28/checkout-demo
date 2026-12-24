/**
 * VisaPay Flow - Card token service
 * Swaps a card for a random token. The card number and CVV are checked, then dropped.
 */

const crypto = require('crypto');
const {
  validateLuhn,
  detectCardBrand,
  validateExpiry,
  validateCvv,
  validateCardholderName,
  maskCardNumber,
  sanitizeCardNumber
} = require('../validators/cardValidator');

class TokenService {
  constructor() {
    /** @type {Map<string, object>} */
    this.tokens = new Map();
    // Salt for PAN fingerprinting (unique per instance)
    this.hmacSalt = crypto.randomBytes(32).toString('hex');
  }

  /**
   * Create an HMAC-SHA256 fingerprint for a PAN to correlate repeat cards safely.
   * @param {string} sanitizedPan 
   * @returns {string}
   */
  generatePanFingerprint(sanitizedPan) {
    return crypto
      .createHmac('sha256', this.hmacSalt)
      .update(sanitizedPan)
      .digest('hex');
  }

  /**
   * Tokenize card data after performing strict validation checks.
   * @param {object} cardData 
   * @param {string} cardData.cardNumber
   * @param {string} cardData.cardholderName
   * @param {string} cardData.expiry
   * @param {string} cardData.cvv
   * @returns {{ success: boolean, token?: string, cardSummary?: object, error?: string, validationDetails?: object }}
   */
  tokenize(cardData) {
    if (!cardData || typeof cardData !== 'object') {
      return { success: false, error: 'Invalid payload: cardData must be an object.' };
    }

    const { cardNumber, cardholderName, expiry, cvv } = cardData;

    // 1. Sanitize and Validate Card Number
    const sanitizedPan = sanitizeCardNumber(cardNumber);
    if (!sanitizedPan) {
      return { success: false, error: 'Card number is required.', field: 'cardNumber' };
    }

    if (!validateLuhn(sanitizedPan)) {
      return {
        success: false,
        error: 'Invalid card number: failed Luhn checksum validation.',
        field: 'cardNumber'
      };
    }

    // 2. Validate Cardholder Name
    const nameCheck = validateCardholderName(cardholderName);
    if (!nameCheck.valid) {
      return { success: false, error: nameCheck.error, field: 'cardholderName' };
    }

    // 3. Validate Expiration
    const expiryCheck = validateExpiry(expiry);
    if (!expiryCheck.valid) {
      return { success: false, error: expiryCheck.error, field: 'expiry' };
    }

    // 4. Validate CVV
    const brandInfo = detectCardBrand(sanitizedPan);
    const cvvCheck = validateCvv(cvv, brandInfo.code);
    if (!cvvCheck.valid) {
      return { success: false, error: cvvCheck.error, field: 'cvv' };
    }

    // 5. Generate secure token
    const randomHex = crypto.randomBytes(16).toString('hex');
    const token = `tok_visa_${randomHex}`;
    const fingerprint = this.generatePanFingerprint(sanitizedPan);
    const last4 = sanitizedPan.slice(-4);
    const maskedPan = maskCardNumber(sanitizedPan);

    const cardSummary = {
      token,
      brand: brandInfo.brand,
      brandCode: brandInfo.code,
      last4,
      maskedPan,
      cardholderName: cardholderName.trim(),
      expiryMonth: String(expiryCheck.month).padStart(2, '0'),
      expiryYear: String(expiryCheck.year),
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(), // 15-min token TTL
      fingerprint
    };

    // Keep only what later steps need: never the card number or the CVV.
    // CVV 000 is the demo's "please decline me" signal, so work that out now and keep the answer.
    this.tokens.set(token, {
      ...cardSummary,
      simulateDecline: cvv.trim() === '000'
    });

    return {
      success: true,
      token,
      cardSummary: {
        token: cardSummary.token,
        brand: cardSummary.brand,
        brandCode: cardSummary.brandCode,
        last4: cardSummary.last4,
        maskedPan: cardSummary.maskedPan,
        cardholderName: cardSummary.cardholderName,
        expiryMonth: cardSummary.expiryMonth,
        expiryYear: cardSummary.expiryYear,
        createdAt: cardSummary.createdAt,
        expiresAt: cardSummary.expiresAt
      }
    };
  }

  /**
   * Retrieve token metadata.
   * @param {string} token 
   * @returns {object|null}
   */
  getToken(token) {
    if (!token || !this.tokens.has(token)) {
      return null;
    }
    const record = this.tokens.get(token);
    // Check expiration
    if (new Date(record.expiresAt).getTime() < Date.now()) {
      this.tokens.delete(token);
      return null;
    }
    return record;
  }
}

module.exports = new TokenService();
