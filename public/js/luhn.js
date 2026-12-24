/**
 * Checkout Demo - Card number, brand and expiry checks for the page
 * The server makes the same checks again in src/validators/cardValidator.js.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CardRules = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  function sanitizeCardNumber(num) {
    if (!num) return '';
    return String(num).replace(/[\s-]/g, '');
  }

  function validateLuhn(cardNumber) {
    const clean = sanitizeCardNumber(cardNumber);
    if (!/^\d{13,19}$/.test(clean)) {
      return false;
    }

    let sum = 0;
    let shouldDouble = false;

    for (let i = clean.length - 1; i >= 0; i--) {
      let digit = parseInt(clean.charAt(i), 10);
      if (shouldDouble) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
      shouldDouble = !shouldDouble;
    }

    return sum % 10 === 0;
  }

  function detectCardBrand(cardNumber) {
    const clean = sanitizeCardNumber(cardNumber);

    if (/^4/.test(clean)) {
      return { brand: 'Visa', code: 'visa', cvvLength: 3, maxPanLength: 16 };
    }
    if (/^(5[1-5]|2(22[1-9]|2[3-9]\d|[3-6]\d{2}|7[01]\d|720))/.test(clean)) {
      return { brand: 'Mastercard', code: 'mastercard', cvvLength: 3, maxPanLength: 16 };
    }
    if (/^3[47]/.test(clean)) {
      return { brand: 'American Express', code: 'amex', cvvLength: 4, maxPanLength: 15 };
    }
    if (/^(6011|65|64[4-9]|622(12[6-9]|1[3-9]\d|[2-8]\d{2}|9[01]\d|92[0-5]))/.test(clean)) {
      return { brand: 'Discover', code: 'discover', cvvLength: 3, maxPanLength: 16 };
    }

    return { brand: 'Card', code: 'generic', cvvLength: 3, maxPanLength: 19 };
  }

  function formatCardNumber(cardNumber) {
    const clean = sanitizeCardNumber(cardNumber);
    const brand = detectCardBrand(clean);

    if (brand.code === 'amex') {
      const p1 = clean.substring(0, 4);
      const p2 = clean.substring(4, 10);
      const p3 = clean.substring(10, 15);
      return [p1, p2, p3].filter(Boolean).join(' ');
    }

    const parts = [];
    for (let i = 0; i < clean.length; i += 4) {
      parts.push(clean.substring(i, i + 4));
    }
    return parts.join(' ');
  }

  function formatExpiry(val) {
    const clean = val.replace(/\D/g, '');
    if (clean.length >= 2) {
      return `${clean.substring(0, 2)}/${clean.substring(2, 4)}`;
    }
    return clean;
  }

  function validateExpiry(expiryStr) {
    if (!expiryStr || typeof expiryStr !== 'string') return false;
    const match = expiryStr.trim().match(/^(\d{2})\/(\d{2})$/);
    if (!match) return false;

    const month = parseInt(match[1], 10);
    const year = parseInt(match[2], 10) + 2000;

    if (month < 1 || month > 12) return false;

    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;

    if (year < curYear || (year === curYear && month < curMonth)) {
      return false;
    }
    if (year > curYear + 25) return false;

    return true;
  }

  return {
    sanitizeCardNumber,
    validateLuhn,
    detectCardBrand,
    formatCardNumber,
    formatExpiry,
    validateExpiry
  };
}));
