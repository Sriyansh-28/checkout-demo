/**
 * Checks the statements the README makes about the API, over real HTTP.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const app = require('../server');

const CARD = { cardNumber: '4242424242424242', cardholderName: 'Jane Doe', expiry: '12/28', cvv: '123' };

describe('What the README says about the API', () => {
  let server;
  let baseUrl;

  const request = async (url, options) => {
    const res = await fetch(baseUrl + url, options);
    return { status: res.status, headers: res.headers, body: await res.json() };
  };
  const post = (url, body, headers = {}) => request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  const newToken = async (card = CARD) => (await post('/api/v1/tokenize', card)).body.token;

  before(async () => {
    process.env.NODE_ENV = 'test';
    server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => server.close());

  it('finds rows for every status the page offers as a filter', async () => {
    const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
    const select = html.match(/<select id="tx-status-filter"[\s\S]*?<\/select>/)[0];
    const statuses = [...select.matchAll(/value="([^"]+)"/g)].map(m => m[1]);
    assert.ok(statuses.includes('SETTLED') && statuses.length >= 5);
    for (const status of statuses) {
      const { body } = await request(`/api/v1/transactions?status=${status}`);
      assert.ok(body.data.transactions.length > 0, `the ${status} filter finds nothing`);
      if (status !== 'ALL') {
        for (const row of body.data.transactions) assert.ok([row.status, row.settlementStatus].includes(status));
      }
    }
  });

  it('reports the time it really took, on a first request and on a replay', async () => {
    const payment = { token: await newToken(), amountCents: 100, currency: 'USD', idempotencyKey: 'latency-check' };
    for (const attempt of ['first request', 'replay']) {
      const startedAt = performance.now();
      const { body } = await post('/api/v1/authorize', payment);
      const roundTrip = performance.now() - startedAt;
      const { latencyMs } = body.telemetry;
      assert.ok(latencyMs > 0 && latencyMs <= roundTrip, `${attempt}: reported ${latencyMs} ms, but the round trip was ${roundTrip.toFixed(1)} ms`);
    }
  });

  it('accepts the idempotency key as a header, and answers a replay with the first result', async () => {
    const payment = { token: await newToken(), amountCents: 2500, currency: 'USD' };
    const first = await post('/api/v1/authorize', payment, { 'Idempotency-Key': 'header-key' });
    const second = await post('/api/v1/authorize', payment, { 'Idempotency-Key': 'header-key' });
    assert.equal(first.headers.get('x-idempotency-replay'), null);
    assert.equal(second.headers.get('x-idempotency-replay'), 'true');
    assert.equal(second.body.transactionId, first.body.transactionId);
    const { body } = await request(`/api/v1/transactions?search=${first.body.transactionId}`);
    assert.equal(body.data.pagination.totalRecords, 1);
  });

  it('repeats the reason when a declined payment is replayed', async () => {
    const payment = { token: await newToken({ ...CARD, cvv: '000' }), amountCents: 100, currency: 'USD', idempotencyKey: 'declined-replay' };
    const first = await post('/api/v1/authorize', payment);
    const second = await post('/api/v1/authorize', payment);
    assert.equal(first.body.status, 'DECLINED');
    assert.equal(second.body.declineReason, first.body.declineReason);
  });

  it('does not treat the made-up sample rows as real requests that can be replayed', async () => {
    const { status } = await post('/api/v1/authorize', { amountCents: 100, currency: 'USD', idempotencyKey: 'idemp_seed_001' });
    assert.equal(status, 400);
  });

  it('never lists tokens, emails, addresses or idempotency keys, because anyone can read the list', async () => {
    const token = await newToken();
    const { body: paid } = await post('/api/v1/authorize', {
      token, amountCents: 100, currency: 'USD', idempotencyKey: 'private-key-1',
      customerEmail: 'private@example.com', billingAddress: { street: '1 Private Street' }
    });
    const { body } = await request('/api/v1/transactions?limit=100');
    const row = body.data.transactions.find(t => t.transactionId === paid.transactionId);
    assert.equal(row.receiptNumber, paid.receipt.receiptNumber);
    const listed = JSON.stringify(body);
    for (const secret of [token, 'private@example.com', '1 Private Street', 'private-key-1']) {
      assert.equal(listed.includes(secret), false, `the list contains ${secret}`);
    }
    const search = await request('/api/v1/transactions?search=private@example.com');
    assert.equal(search.body.data.pagination.totalRecords, 0, 'the list can be searched by email');
  });

  it('raises the risk score after five payments with one card in a minute', async () => {
    const token = await newToken({ ...CARD, cardNumber: '6011000990139424' });
    const results = [];
    for (let i = 0; i < 6; i++) results.push((await post('/api/v1/authorize', { token, amountCents: 100, currency: 'USD' })).body);
    assert.deepEqual(results.map(r => r.telemetry.flags.includes('RAPID_VELOCITY_ANOMALY')), [false, false, false, false, false, true]);
    assert.equal(results[5].telemetry.riskLevel, 'MEDIUM');
    assert.equal(results[5].status, 'AUTHORIZED');
  });
});
