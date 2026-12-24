/**
 * Checks what happens to card numbers and CVVs after the server has seen them.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const util = require('node:util');
const app = require('../server');
const tokenService = require('../src/services/tokenService');
const paymentService = require('../src/services/paymentService');
const transactionStore = require('../src/services/transactionStore');

const CARD = { cardNumber: '4111 1111 1111 1111', cardholderName: 'Jane Doe', expiry: '12/28', cvv: '739' };
const PAN = '4111111111111111';

/** Collect every key and value the server still holds, however deeply it is nested. */
function everythingHeldIn(root, seen = new Set(), found = []) {
  if (root === null || typeof root !== 'object') {
    found.push(String(root));
    return found;
  }
  if (seen.has(root)) return found;
  seen.add(root);
  const entries = root instanceof Map ? [...root.entries()] : Object.entries(root);
  for (const [key, value] of entries) {
    found.push(String(key));
    everythingHeldIn(value, seen, found);
  }
  return found;
}

describe('Card data on the server', () => {
  let server;
  let baseUrl;

  const post = async (path, body) => {
    const res = await fetch(baseUrl + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
    return { status: res.status, body: await res.json() };
  };

  before(async () => {
    process.env.NODE_ENV = 'test';
    server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => server.close());

  it('keeps no card number and no CVV in memory after making a token and paying', async () => {
    const { body } = await post('/api/v1/tokenize', CARD);
    await post('/api/v1/authorize', { token: body.token, amountCents: 1000, currency: 'USD' });

    const held = everythingHeldIn({ tokenService, paymentService, transactionStore });
    assert.ok(held.includes(body.token), 'the walk should at least find the token');
    assert.deepEqual(held.filter(v => v.replace(/[\s-]/g, '').includes(PAN)), [], 'card number found in memory');
    assert.deepEqual(held.filter(v => v.trim() === CARD.cvv), [], 'CVV found in memory');
  });

  it('decides the CVV 000 test decline when the token is made, and keeps only the answer', () => {
    const declined = tokenService.tokenize({ ...CARD, cvv: '000' });
    const normal = tokenService.tokenize(CARD);
    assert.equal(tokenService.getToken(declined.token).simulateDecline, true);
    assert.equal(tokenService.getToken(normal.token).simulateDecline, false);
    assert.equal(Object.values(tokenService.getToken(declined.token)).includes('000'), false);
  });

  it('sends back only the last four digits', async () => {
    const { body } = await post('/api/v1/tokenize', CARD);
    const sent = JSON.stringify(body);
    assert.equal(body.cardSummary.last4, '1111');
    assert.equal(sent.includes(PAN), false);
    assert.equal(sent.includes('fingerprint'), false);
  });

  it('answers 400 to broken JSON and does not log the card number in it', async t => {
    const logged = [];
    t.mock.method(console, 'error', (...args) => logged.push(util.format(...args)));
    const res = await post('/api/v1/tokenize', `{"cardNumber":"${PAN}","cvv":"739",}`);
    assert.equal(logged.join('\n').includes(PAN), false, 'the card number was written to the log');
    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
  });

  it('stops accepting a token after 15 minutes', t => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const { token } = tokenService.tokenize(CARD);
    t.mock.timers.tick(15 * 60 * 1000);
    assert.ok(tokenService.getToken(token), 'still valid at 15 minutes');
    t.mock.timers.tick(1);
    assert.equal(tokenService.getToken(token), null);
  });
});
