/**
 * VisaPay Flow - Card & Payment Validation Engine
 * Implements strict Luhn Mod-10 algorithm, expiry, CVV, and currency validation.
 */

/**
 * Clean card number by stripping whitespace and dashes.
 * @param {string} cardNumber 
 * @returns {string}
 */
function sanitizeCardNumber(cardNumber) {
  if (typeof cardNumber !== 'string' && typeof cardNumber !== 'number') return '';
  return String(cardNumber).replace(/[\s-]/g, '');
}

/**
 * Validate card number using Luhn Algorithm (Mod 10).
 * @param {string} cardNumber 
 * @returns {boolean}
 */
function validateLuhn(cardNumber) {
  const sanitized = sanitizeCardNumber(cardNumber);
  if (!/^\d{13,19}$/.test(sanitized)) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = sanitized.length - 1; i >= 0; i--) {
    let digit = parseInt(sanitized.charAt(i), 10);

    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }

    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

/**
 * Detect card network brand based on IIN / BIN prefixes.
 * @param {string} cardNumber 
 * @returns {{ brand: string, code: string, cvvLength: number[], maxPanLength: number, icon: string }}
 */
function detectCardBrand(cardNumber) {
  const sanitized = sanitizeCardNumber(cardNumber);

  // Visa: starts with 4
  if (/^4/.test(sanitized)) {
    return {
      brand: 'Visa',
      code: 'visa',
      cvvLength: [3],
      maxPanLength: 16,
      icon: 'visa',
      gaps: [4, 8, 12]
    };
  }

  // Mastercard: 51-55 or 2221-2720
  if (/^(5[1-5]|2(2[2-9][1-9]|[3-6]\d{2}|7[01]\d|720))/.test(sanitized)) {
    return {
      brand: 'Mastercard',
      code: 'mastercard',
      cvvLength: [3],
      maxPanLength: 16,
      icon: 'mastercard',
      gaps: [4, 8, 12]
    };
  }

  // American Express: 34 or 37
  if (/^3[47]/.test(sanitized)) {
    return {
      brand: 'American Express',
      code: 'amex',
      cvvLength: [4],
      maxPanLength: 15,
      icon: 'amex',
      gaps: [4, 10]
    };
  }

  // Discover: 6011, 622126-622925, 644-649, 65
  if (/^(6011|65|64[4-9]|622(12[6-9]|1[3-9]\d|[2-8]\d{2}|9[01]\d|92[0-5]))/.test(sanitized)) {
    return {
      brand: 'Discover',
      code: 'discover',
      cvvLength: [3],
      maxPanLength: 16,
      icon: 'discover',
      gaps: [4, 8, 12]
    };
  }

  return {
    brand: 'Unknown',
    code: 'generic',
    cvvLength: [3, 4],
    maxPanLength: 19,
    icon: 'credit-card',
    gaps: [4, 8, 12, 16]
  };
}

/**
 * Format PAN with spaces according to card brand gaps.
 * @param {string} cardNumber 
 * @returns {string}
 */
function formatCardNumber(cardNumber) {
  const sanitized = sanitizeCardNumber(cardNumber);
  const brand = detectCardBrand(sanitized);

  if (brand.code === 'amex') {
    // 4-6-5 format
    const part1 = sanitized.substring(0, 4);
    const part2 = sanitized.substring(4, 10);
    const part3 = sanitized.substring(10, 15);
    return [part1, part2, part3].filter(Boolean).join(' ');
  }

  // Standard 4-4-4-4 format
  const parts = [];
  for (let i = 0; i < sanitized.length; i += 4) {
    parts.push(sanitized.substring(i, i + 4));
  }
  return parts.join(' ');
}

/**
 * Validate card expiration date.
 * @param {string} expiry - Format MM/YY or MM/YYYY
 * @param {Date} [referenceDate] - Optional reference date for testing
 * @returns {{ valid: boolean, error?: string, month?: number, year?: number }}
 */
function validateExpiry(expiry, referenceDate = new Date()) {
  if (!expiry || typeof expiry !== 'string') {
    return { valid: false, error: 'Expiration date is required.' };
  }

  const trimmed = expiry.trim();
  const match = trimmed.match(/^(\d{1,2})\/(\d{2}|\d{4})$/);
  if (!match) {
    return { valid: false, error: 'Invalid format. Use MM/YY or MM/YYYY.' };
  }

  const month = parseInt(match[1], 10);
  let year = parseInt(match[2], 10);

  if (month < 1 || month > 12) {
    return { valid: false, error: 'Month must be between 01 and 12.' };
  }

  // Normalize two-digit year
  if (match[2].length === 2) {
    year += 2000;
  }

  const refYear = referenceDate.getFullYear();
  const refMonth = referenceDate.getMonth() + 1; // 1-12

  if (year < refYear || (year === refYear && month < refMonth)) {
    return { valid: false, error: 'Card has already expired.' };
  }

  if (year > refYear + 25) {
    return { valid: false, error: 'Expiration date is too far in the future.' };
  }

  return { valid: true, month, year };
}

/**
 * Validate CVV / CVC code.
 * @param {string} cvv 
 * @param {string} [brandCode] 
 * @returns {{ valid: boolean, error?: string }}
 */
function validateCvv(cvv, brandCode = 'visa') {
  if (!cvv || typeof cvv !== 'string') {
    return { valid: false, error: 'CVV is required.' };
  }

  const clean = cvv.trim();
  if (!/^\d+$/.test(clean)) {
    return { valid: false, error: 'CVV must contain numbers only.' };
  }

  const requiredLen = brandCode === 'amex' ? 4 : 3;
  if (clean.length !== requiredLen) {
    return {
      valid: false,
      error: `CVV must be exactly ${requiredLen} digits${brandCode === 'amex' ? ' for American Express' : ''}.`
    };
  }

  return { valid: true };
}

/**
 * Validate cardholder full name.
 * @param {string} name 
 * @returns {{ valid: boolean, error?: string }}
 */
function validateCardholderName(name) {
  if (!name || typeof name !== 'string') {
    return { valid: false, error: 'Cardholder name is required.' };
  }

  const trimmed = name.trim();
  if (trimmed.length < 2) {
    return { valid: false, error: 'Cardholder name must be at least 2 characters.' };
  }

  if (trimmed.length > 50) {
    return { valid: false, error: 'Cardholder name cannot exceed 50 characters.' };
  }

  if (!/^[a-zA-Z\s.'-]+$/.test(trimmed)) {
    return { valid: false, error: 'Name contains invalid characters. Use letters, spaces, hyphens, or apostrophes.' };
  }

  return { valid: true };
}

/**
 * Supported currencies and their formatting options.
 */
const SUPPORTED_CURRENCIES = {
  USD: { code: 'USD', symbol: '$', rate: 1.0, locale: 'en-US', name: 'US Dollar' },
  EUR: { code: 'EUR', symbol: '€', rate: 0.92, locale: 'de-DE', name: 'Euro' },
  GBP: { code: 'GBP', symbol: '£', rate: 0.79, locale: 'en-GB', name: 'British Pound' },
  INR: { code: 'INR', symbol: '₹', rate: 86.2, locale: 'en-IN', name: 'Indian Rupee' }
};

/**
 * Validate supported currency code.
 * @param {string} currencyCode 
 * @returns {boolean}
 */
function isSupportedCurrency(currencyCode) {
  return Boolean(currencyCode && SUPPORTED_CURRENCIES[currencyCode.toUpperCase()]);
}

/**
 * Format currency amount with locale symbol.
 * @param {number} amount 
 * @param {string} currencyCode 
 * @returns {string}
 */
function formatCurrency(amount, currencyCode = 'USD') {
  const curr = SUPPORTED_CURRENCIES[currencyCode.toUpperCase()] || SUPPORTED_CURRENCIES.USD;
  try {
    return new Intl.NumberFormat(curr.locale, {
      style: 'currency',
      currency: curr.code
    }).format(amount);
  } catch {
    return `${curr.symbol}${Number(amount).toFixed(2)}`;
  }
}

/**
 * Mask PAN keeping only last 4 digits visible.
 * @param {string} cardNumber 
 * @returns {string}
 */
function maskCardNumber(cardNumber) {
  const sanitized = sanitizeCardNumber(cardNumber);
  if (sanitized.length < 4) return sanitized;
  const last4 = sanitized.slice(-4);
  return `•••• •••• •••• ${last4}`;
}

module.exports = {
  sanitizeCardNumber,
  validateLuhn,
  detectCardBrand,
  formatCardNumber,
  validateExpiry,
  validateCvv,
  validateCardholderName,
  SUPPORTED_CURRENCIES,
  isSupportedCurrency,
  formatCurrency,
  maskCardNumber
};
