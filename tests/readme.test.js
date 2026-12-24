/**
 * Runs the API examples in README.md against the server, so they can't go out of date.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const app = require('../server');

const readme = fs.readFileSync(path.join(__dirname, '../README.md'), 'utf8');
const [cardRequest, cardAnswer, paymentRequest, paymentAnswer] = [...readme.matchAll(/```json\r?\n([\s\S]*?)```/g)].map(m => JSON.parse(m[1]));

/** Every documented field must be in the real answer with the same value. Random ids only need the same shape. */
function assertDocumented(documented, real, where = 'answer') {
  for (const [key, value] of Object.entries(documented)) {
    if (value && typeof value === 'object') assertDocumented(value, real[key], `${where}.${key}`);
    else if (['token', 'transactionId'].includes(key)) assert.equal(real[key].replace(/[0-9a-f]/g, 'x'), value.replace(/[0-9a-f]/g, 'x'), `${where}.${key}`);
    else assert.equal(real[key], value, `${where}.${key}`);
  }
}

describe('README API examples', () => {
  let server;
  before(() => new Promise(resolve => { server = http.createServer(app).listen(0, '127.0.0.1', resolve); }));
  after(() => server.close());

  it('work as written', async () => {
    const post = async (url, body) => {
      const res = await fetch(`http://127.0.0.1:${server.address().port}${url}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      return { status: res.status, body: await res.json() };
    };
    const card = await post('/api/v1/tokenize', cardRequest);
    assert.equal(card.status, 201);
    assertDocumented(cardAnswer, card.body);

    const payment = await post('/api/v1/authorize', { ...paymentRequest, token: card.body.token });
    assert.equal(payment.status, 200);
    assertDocumented(paymentAnswer, payment.body);
  });
});
