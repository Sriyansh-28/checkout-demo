/**
 * Money helpers. Every amount in this project is a whole number of cents: 14999 is $149.99.
 *
 * The browser has its own copy in public/js/money.js. tests/money.test.js checks that they agree.
 */

// Fixed example rates, not live ones. They are whole numbers too (9200 per 10,000 is 0.92),
// so a conversion is exact until its single rounding step.
const CURRENCIES = {
  USD: { ratePer10k: 10000, locale: 'en-US' },
  EUR: { ratePer10k: 9200, locale: 'de-DE' },
  GBP: { ratePer10k: 7900, locale: 'en-GB' },
  INR: { ratePer10k: 862000, locale: 'en-IN' }
};

function isSupportedCurrency(code) {
  return typeof code === 'string' && Object.hasOwn(CURRENCIES, code.toUpperCase());
}

/** True only for a positive whole number, small enough for JavaScript to hold exactly. */
function isWholeCents(value) {
  return Number.isSafeInteger(value) && value > 0;
}

/** Convert US cents to the smallest unit of another currency, rounding half a cent up. */
function convertUsdCents(usdCents, code) {
  return Math.round(usdCents * CURRENCIES[code].ratePer10k / 10000);
}

/** Turn cents into text for people to read. This is the only place that divides by 100. */
function formatCents(cents, code) {
  return new Intl.NumberFormat(CURRENCIES[code].locale, { style: 'currency', currency: code }).format(cents / 100);
}

module.exports = { CURRENCIES, isSupportedCurrency, isWholeCents, convertUsdCents, formatCents };
