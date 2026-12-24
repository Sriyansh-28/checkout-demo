/**
 * Money helpers for the page. Every amount is a whole number of cents: 14999 is $149.99.
 *
 * This is the browser's copy of src/money.js. tests/money.test.js checks that they agree.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Money = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  // Fixed example rates, not live ones: 9200 per 10,000 is 0.92.
  const CURRENCIES = {
    USD: { ratePer10k: 10000, locale: 'en-US' },
    EUR: { ratePer10k: 9200, locale: 'de-DE' },
    GBP: { ratePer10k: 7900, locale: 'en-GB' },
    INR: { ratePer10k: 862000, locale: 'en-IN' }
  };

  function convertUsdCents(usdCents, code) {
    return Math.round(usdCents * CURRENCIES[code].ratePer10k / 10000);
  }

  function formatCents(cents, code) {
    return new Intl.NumberFormat(CURRENCIES[code].locale, { style: 'currency', currency: code }).format(cents / 100);
  }

  return { CURRENCIES, convertUsdCents, formatCents };
}));
