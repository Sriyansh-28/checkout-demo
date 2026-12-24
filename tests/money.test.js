/**
 * Amounts are whole cents everywhere: 14999 means $149.99.
 * All four currencies split into 100 smaller units, so "cents" also means pence and paise.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const app = require('../server');
const tokenService = require('../src/services/tokenService');
const paymentService = require('../src/services/paymentService');
const transactionStore = require('../src/services/transactionStore');
const serverMoney = require('../src/money');
const browserMoney = require('../public/js/money');

const CART_USD_CENTS = 14999;

// A new card number for each payment, so the "too many payments in a minute" rule stays out of the way.
const cards = ['4111111111111111', '4012888888881881', '4242424242424242', '4000123456789017', '5105105105105100', '5555555555554444', '6011000990139424'];
let nextCard = 0;
const newToken = () => tokenService.tokenize({
  cardNumber: cards[nextCard++ % cards.length], cardholderName: 'Jane Doe', expiry: '12/28', cvv: '123'
}).token;
const authorize = fields => paymentService.authorize({ token: newToken(), currency: 'USD', ...fields });

describe('Whole cents', () => {
  it('charges, stores and returns whole cents', async () => {
    const { statusCode, body } = await authorize({ amountCents: CART_USD_CENTS });
    assert.equal(statusCode, 200);
    assert.deepEqual(body.receipt.financials, {
      subtotalCents: 14999,
      processingFeeCents: 0,
      taxCents: 0,
      totalCents: 14999,
      currency: 'USD',
      formattedTotal: '$149.99'
    });
    assert.equal(transactionStore.findById(body.transactionId).amountCents, 14999);
  });

  it('rejects anything that is not a positive whole number of cents', async () => {
    for (const amountCents of [149.99, 0.1, 0, -10, NaN, Infinity, '14999', '12abc', true, null, undefined, [100], 2 ** 53]) {
      const { statusCode, body } = await authorize({ amountCents });
      assert.equal(statusCode, 400, `${String(amountCents)} was accepted`);
      assert.equal(body.field, 'amountCents');
    }
  });

  it('refuses the old "amount" field instead of reading dollars as cents', async () => {
    assert.equal((await authorize({ amount: 149.99 })).statusCode, 400);
    assert.equal((await authorize({ amount: 150 })).statusCode, 400);
  });

  it('holds only whole cents in the sample rows', () => {
    for (const row of transactionStore.transactions) {
      assert.ok(Number.isSafeInteger(row.amountCents), row.transactionId);
      for (const item of row.items) assert.ok(Number.isSafeInteger(item.unitPriceCents), row.transactionId);
    }
  });
});

describe('Currency conversion', () => {
  it('converts the cart price exactly, rounding half a cent up', () => {
    const { convertUsdCents } = serverMoney;
    assert.equal(convertUsdCents(14999, 'USD'), 14999);
    assert.equal(convertUsdCents(14999, 'EUR'), 13799); // 13,799.08
    assert.equal(convertUsdCents(14999, 'GBP'), 11849); // 11,849.21
    assert.equal(convertUsdCents(14999, 'INR'), 1292914); // 1,292,913.8
    assert.equal(convertUsdCents(50, 'GBP'), 40); // 39.5
  });

  it('always gives whole cents that never go down as the price goes up', () => {
    for (const currency of Object.keys(serverMoney.CURRENCIES)) {
      let last = 0;
      for (let cents = 1; cents <= 5000; cents++) {
        const converted = serverMoney.convertUsdCents(cents, currency);
        assert.ok(Number.isSafeInteger(converted) && converted >= last, `${cents} in ${currency}`);
        last = converted;
      }
    }
  });

  it('formats cents for reading', () => {
    const { formatCents } = serverMoney;
    assert.equal(formatCents(14999, 'USD'), '$149.99');
    assert.equal(formatCents(5, 'USD'), '$0.05');
    assert.equal(formatCents(100, 'GBP'), '£1.00');
    assert.equal(formatCents(1292914, 'INR'), '₹12,929.14');
    assert.match(formatCents(13799, 'EUR'), /^137,99\s€$/);
  });

  it('gives the same answers in the browser copy and the server copy', () => {
    assert.deepEqual(Object.keys(browserMoney.CURRENCIES), Object.keys(serverMoney.CURRENCIES));
    for (const currency of Object.keys(serverMoney.CURRENCIES)) {
      for (const cents of [1, 50, 99, 12345, CART_USD_CENTS, 999999]) {
        const converted = serverMoney.convertUsdCents(cents, currency);
        assert.equal(browserMoney.convertUsdCents(cents, currency), converted);
        assert.equal(browserMoney.formatCents(converted, currency), serverMoney.formatCents(converted, currency));
      }
    }
  });
});

describe('The $10,000 review limit', () => {
  const HIGH = 1000000; // $10,000.00

  for (const currency of ['USD', 'EUR', 'GBP', 'INR']) {
    it(`compares like with like in ${currency}`, async () => {
      const limit = serverMoney.convertUsdCents(HIGH, currency);
      const cart = await authorize({ amountCents: serverMoney.convertUsdCents(CART_USD_CENTS, currency), currency });
      const atLimit = await authorize({ amountCents: limit, currency });
      const overLimit = await authorize({ amountCents: limit + 1, currency });
      assert.equal(cart.body.status, 'AUTHORIZED', 'the $149.99 cart');
      assert.equal(atLimit.body.status, 'AUTHORIZED', 'exactly $10,000');
      assert.equal(overLimit.body.status, 'FLAGGED_REVIEW', 'one cent over $10,000');
    });
  }
});

describe('Whole cents over HTTP', () => {
  let server;
  before(() => new Promise(resolve => { server = http.createServer(app).listen(0, '127.0.0.1', resolve); }));
  after(() => server.close());

  it('lists transactions in whole cents', async () => {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/transactions?limit=100`);
    const { data } = await res.json();
    assert.ok(data.transactions.length >= 6);
    for (const row of data.transactions) {
      assert.ok(Number.isSafeInteger(row.amountCents), row.transactionId);
      assert.equal('amount' in row, false);
    }
  });
});
