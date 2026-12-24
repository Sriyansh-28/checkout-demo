/**
 * VisaPay Flow - Luhn Algorithm & Validation Test Suite
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  validateLuhn,
  detectCardBrand,
  formatCardNumber,
  validateExpiry,
  validateCvv,
  validateCardholderName,
  maskCardNumber
} = require('../src/validators/cardValidator');
const { isSupportedCurrency, formatCents } = require('../src/money');

describe('Luhn Mod-10 Checksum Algorithm Verification', () => {
  it('should validate authentic Visa test card numbers', () => {
    assert.strictEqual(validateLuhn('4000123456789017'), true);
    assert.strictEqual(validateLuhn('4242 4242 4242 4242'), true);
    assert.strictEqual(validateLuhn('4111-1111-1111-1111'), true);
    assert.strictEqual(validateLuhn('4012888888881881'), true);
  });

  it('should reject cards failing Luhn checksum check digit', () => {
    assert.strictEqual(validateLuhn('4000123456789010'), false);
    assert.strictEqual(validateLuhn('4242424242424241'), false);
    assert.strictEqual(validateLuhn('4111111111111112'), false);
  });

  it('should reject malformed, empty, or non-numeric inputs', () => {
    assert.strictEqual(validateLuhn(''), false);
    assert.strictEqual(validateLuhn(null), false);
    assert.strictEqual(validateLuhn(undefined), false);
    assert.strictEqual(validateLuhn('4111ABCD1111EFGH'), false);
    assert.strictEqual(validateLuhn('12345'), false); // Too short
  });
});

describe('Card Brand Detection & Formatting', () => {
  it('should detect Visa cards starting with 4', () => {
    const brand = detectCardBrand('4000123456789010');
    assert.strictEqual(brand.brand, 'Visa');
    assert.strictEqual(brand.code, 'visa');
    assert.deepStrictEqual(brand.cvvLength, [3]);
  });

  it('should detect Mastercard and Amex cards correctly', () => {
    const mc = detectCardBrand('5105105105105100');
    assert.strictEqual(mc.brand, 'Mastercard');

    const amex = detectCardBrand('378282246310005');
    assert.strictEqual(amex.brand, 'American Express');
    assert.deepStrictEqual(amex.cvvLength, [4]);
  });

  it('should format standard PAN with 4-digit spacing', () => {
    assert.strictEqual(formatCardNumber('4000123456789010'), '4000 1234 5678 9010');
  });

  it('should format Amex PAN with 4-6-5 spacing', () => {
    assert.strictEqual(formatCardNumber('378282246310005'), '3782 822463 10005');
  });

  it('should mask PAN keeping only last 4 visible', () => {
    assert.strictEqual(maskCardNumber('4000123456789010'), '•••• •••• •••• 9010');
    assert.strictEqual(maskCardNumber('4242424242424242'), '•••• •••• •••• 4242');
  });
});

describe('Expiration Date Validation', () => {
  const refDate = new Date(2026, 10, 1); // Nov 2026

  it('should accept valid future expiration date', () => {
    const res = validateExpiry('12/28', refDate);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.month, 12);
    assert.strictEqual(res.year, 2028);
  });

  it('should reject expired dates in the past', () => {
    const res = validateExpiry('05/22', refDate);
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.error, 'Card has already expired.');
  });

  it('should reject invalid months', () => {
    const res = validateExpiry('13/28', refDate);
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.error, 'Month must be between 01 and 12.');
  });

  it('should reject malformed formats', () => {
    const res = validateExpiry('invalid-date', refDate);
    assert.strictEqual(res.valid, false);
  });
});

describe('CVV & Cardholder Name Validation', () => {
  it('should validate 3-digit CVV for Visa', () => {
    assert.strictEqual(validateCvv('123', 'visa').valid, true);
    assert.strictEqual(validateCvv('12', 'visa').valid, false);
    assert.strictEqual(validateCvv('1234', 'visa').valid, false);
    assert.strictEqual(validateCvv('abc', 'visa').valid, false);
  });

  it('should validate 4-digit CVV for Amex', () => {
    assert.strictEqual(validateCvv('1234', 'amex').valid, true);
    assert.strictEqual(validateCvv('123', 'amex').valid, false);
  });

  it('should validate cardholder name', () => {
    assert.strictEqual(validateCardholderName('Jane Doe').valid, true);
    assert.strictEqual(validateCardholderName("O'Connor-Smith").valid, true);
    assert.strictEqual(validateCardholderName('A').valid, false); // Too short
    assert.strictEqual(validateCardholderName('Jane123').valid, false); // Digits not allowed
  });
});

describe('Multi-Currency Validation & Formatting', () => {
  it('should accept supported currencies: USD, EUR, GBP, INR', () => {
    assert.strictEqual(isSupportedCurrency('USD'), true);
    assert.strictEqual(isSupportedCurrency('eur'), true);
    assert.strictEqual(isSupportedCurrency('GBP'), true);
    assert.strictEqual(isSupportedCurrency('INR'), true);
    assert.strictEqual(isSupportedCurrency('XYZ'), false);
  });

  it('should format currency correctly with symbol', () => {
    const formatted = formatCents(14999, 'USD');
    assert.match(formatted, /\$149\.99/);
  });
});
