/**
 * Smoke test: starts the real server, opens the real page in Chrome or Edge, and uses it.
 *
 * Run with: npm run smoke
 * It uses the Chrome or Edge already installed on this computer and downloads nothing.
 */

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const net = require('node:net');
const path = require('node:path');
const { chromium } = require('playwright-core');
const axeSource = require('axe-core').source;

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

// Generous, because a laptop that is short of memory can be slow. A passing check never waits this long.
const TIMEOUT = 20000;

let server;
let browser;
let baseUrl;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await freePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '../..'),
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'ignore', 'inherit']
  });
  for (let i = 0; i < 100; i++) {
    const up = await fetch(`${baseUrl}/api/v1/health`).then(r => r.ok, () => false);
    if (up) return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error('The server did not start within 5 seconds.');
}

async function startBrowser() {
  const channels = process.env.BROWSER_CHANNEL ? [process.env.BROWSER_CHANNEL] : ['chrome', 'msedge'];
  const problems = [];
  for (const channel of channels) {
    try {
      // Without a GPU process Chrome closes in about 3 seconds instead of 15 on the author's laptop.
      return await chromium.launch({ channel, headless: true, args: ['--disable-gpu'] });
    } catch (err) {
      problems.push(`${channel}: ${err.message.split('\n')[0]}`);
    }
  }
  throw new Error(`Install Chrome or Edge to run the smoke test.\n${problems.join('\n')}`);
}

/** Open the page in its own browser context, so tests can't affect each other's page. */
async function withPage(options, run) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(TIMEOUT);
  const pageErrors = [];
  page.on('pageerror', err => pageErrors.push(err.message));
  page.dialogs = [];
  page.on('dialog', async dialog => {
    page.dialogs.push(dialog.message());
    await dialog.accept();
  });
  try {
    await page.goto(baseUrl);
    await page.waitForSelector('.btn-view-receipt');
    await run(page);
    assert.deepEqual(pageErrors, [], 'the page threw an error');
  } finally {
    await context.close();
  }
}

async function fillCustomer(page) {
  await page.fill('#customer-name', 'Jane Doe');
  await page.fill('#customer-email', 'jane@example.com');
  await page.fill('#street-address', '1 Example Street');
  await page.fill('#city-input', 'Springfield');
  await page.fill('#state-input', 'CA');
  await page.fill('#postal-code', '00000');
  await page.click('#btn-to-step-2');
  await page.waitForSelector('#step-2-container.active');
}

async function useDemoCard(page, label = /^\s*Valid/) {
  await page.locator('.test-cards-panel .btn-chip', { hasText: label }).click();
  await page.click('#btn-to-step-3');
  await page.waitForSelector('#step-3-container.active');
}

async function pay(page) {
  await page.click('#btn-submit-authorization');
  await page.waitForSelector('#step-4-container.active');
}

async function openReceiptDialog(page) {
  await page.locator('.btn-view-receipt').first().click();
  await page.waitForSelector('#receipt-modal:not([hidden])');
}

/** Visit the four steps in order and call check(stepName) on each one. */
async function onEveryStep(page, check) {
  await check('step 1');
  await fillCustomer(page);
  await check('step 2');
  await useDemoCard(page);
  await check('step 3');
  await pay(page);
  await check('step 4');
}

describe('Checkout page in a real browser', { concurrency: 3 }, () => {
  before(async () => {
    await startServer();
    browser = await startBrowser();
  });

  after(async () => {
    if (browser) await browser.close();
    if (server) server.kill();
  });

  for (const currency of ['USD', 'EUR', 'GBP', 'INR']) {
    it(`pays for the cart in ${currency}, and the receipt shows the total from the review step`, () => withPage({}, async page => {
      await fillCustomer(page);
      await page.selectOption('#currency-select', currency);
      await useDemoCard(page);
      const reviewed = await page.textContent('#rev-charge-total');
      await pay(page);
      assert.equal(await page.textContent('#rec-total'), reviewed);
      assert.match(reviewed, new RegExp(`${currency}$`));
    }));
  }

  it('shows a decline when the test CVV is 000', () => withPage({}, async page => {
    await fillCustomer(page);
    await useDemoCard(page, /Declined/);
    await page.click('#btn-submit-authorization');
    await page.waitForFunction(() => !document.getElementById('btn-submit-authorization').disabled);
    assert.match(page.dialogs.join(), /declined/i);
    assert.equal(await page.isVisible('#step-4-container'), false);
  }));

  it('clears the card number and CVV from the page once the server has made a token', () => withPage({}, async page => {
    await fillCustomer(page);
    await useDemoCard(page);
    await pay(page);
    assert.equal(await page.inputValue('#card-number'), '');
    assert.equal(await page.inputValue('#card-cvv'), '');
    const text = await page.evaluate(() => document.documentElement.textContent.replace(/\s/g, ''));
    assert.equal(text.includes('4000123456789017'), false, 'the full card number is still on the page');
  }));

  it('does not pay twice when the reply is lost and the shopper clicks Authorize again', () => withPage({}, async page => {
    const count = async () => (await (await fetch(`${baseUrl}/api/v1/transactions?search=Lost Reply`)).json()).data.pagination.totalRecords;
    await fillCustomer(page);
    await page.locator('.test-cards-panel .btn-chip').first().click();
    await page.fill('#cardholder-name', 'Lost Reply');
    await page.click('#btn-to-step-3');
    await page.route('**/api/v1/authorize', async route => {
      await route.fetch(); // the server gets the request and records the payment...
      await route.abort(); // ...but the browser never sees the answer
    }, { times: 1 });
    await page.click('#btn-submit-authorization');
    await page.waitForFunction(() => !document.getElementById('btn-submit-authorization').disabled);
    assert.equal(await count(), 1);
    await pay(page);
    assert.equal(await count(), 1);
  }));

  // No motion here, or the buttons would still be growing when they are measured.
  it('makes all text bigger with the text size buttons', () => withPage({ reducedMotion: 'reduce' }, async page => {
    const sizes = () => page.evaluate(() => ['.portal-title', '.step-title', '.form-label', '#customer-name', '#btn-to-step-2', '.form-help', '.tx-table td', '.summary-heading']
      .map(s => parseFloat(getComputedStyle(document.querySelector(s)).fontSize)));
    const at100 = await sizes();
    for (const scale of [1.15, 1.3]) {
      await page.click('#btn-font-increase');
      const now = await sizes();
      // Headings use clamp() with a vw part, which rightly doesn't scale, so allow a little slack.
      now.forEach((size, i) => assert.ok(size / at100[i] > 1 + (scale - 1) * 0.75, `text ${i} went from ${at100[i]}px to ${size}px at ${scale}`));
    }
  }));

  // Letters are wider in some systems' fonts, so check with a wide one as well as the page's own.
  for (const font of ['the system font', 'a wide font']) it(`never scrolls sideways on a 320px wide screen, on any step, at 100%, 115% or 130% text, in ${font}`, () => withPage({ viewport: { width: 320, height: 700 } }, async page => {
    if (font === 'a wide font') await page.addStyleTag({ content: '* { font-family: Verdana, "DejaVu Sans", sans-serif !important; }' });
    // Rupees give the longest price.
    await page.evaluate(() => {
      const select = document.getElementById('currency-select');
      select.value = 'INR';
      select.dispatchEvent(new Event('change'));
    });
    const tooWide = [];
    await onEveryStep(page, async step => {
      for (const size of ['100%', '115%', '130%']) {
        assert.equal(await page.textContent('#font-scale-indicator'), size);
        const width = await page.evaluate(() => document.documentElement.scrollWidth);
        if (width > 320) tooWide.push(`${step} at ${size} is ${width}px wide`);
        // A word that is split over two lines has more than one box.
        const split = await page.evaluate(() => [...document.querySelectorAll('.receipt-table th, .receipt-table td, #rev-charge-total')].flatMap(cell => {
          const text = cell.firstChild;
          return [...text.textContent.matchAll(/\S+/g)].filter(word => {
            const range = document.createRange();
            range.setStart(text, word.index);
            range.setEnd(text, word.index + word[0].length);
            return range.getClientRects().length > 1;
          }).map(word => word[0]);
        }));
        for (const word of split) tooWide.push(`${step} at ${size} splits "${word}"`);
        if (size !== '130%') await page.click('#btn-font-increase');
      }
      await page.click('#btn-font-decrease');
      await page.click('#btn-font-decrease');
    });
    assert.deepEqual(tooWide, []);
  }));

  it('reaches the skip link first, and the link moves focus to the checkout', () => withPage({}, async page => {
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'skip-link');
    await page.waitForFunction(() => document.activeElement.getBoundingClientRect().top >= 0);
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'main-content');
  }));

  it('draws a 3px outline on every control reached with the Tab key', () => withPage({ reducedMotion: 'reduce' }, async page => {
    const seen = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const el = await page.evaluate(() => {
        const e = document.activeElement;
        const s = getComputedStyle(e);
        return e === document.body ? null : { name: `${e.tagName}#${e.id}`, style: s.outlineStyle, width: s.outlineWidth };
      });
      if (!el || seen.some(s => s.name === el.name && el.name.endsWith('#') === false)) break;
      seen.push(el);
    }
    assert.ok(seen.length > 15, `only reached ${seen.length} controls`);
    assert.deepEqual(seen.filter(s => s.style === 'none' || s.width !== '3px'), []);
  }));

  it('marks wrong fields with aria-invalid and a linked message, on both forms', () => withPage({}, async page => {
    const problems = form => page.evaluate(selector => [...document.querySelectorAll(`${selector} input`)].filter(input => {
      const messages = input.getAttribute('aria-describedby').split(' ').map(id => document.getElementById(id));
      const message = messages.find(m => m.id.endsWith('-error'));
      return input.getAttribute('aria-invalid') !== 'true' || !message.textContent.trim();
    }).map(input => input.id), form);
    await page.click('#btn-to-step-2');
    assert.deepEqual(await problems('#form-step-1'), []);
    await fillCustomer(page);
    await page.fill('#cardholder-name', '');
    await page.click('#btn-to-step-3');
    assert.deepEqual(await problems('#form-step-2'), []);
    await page.locator('.test-cards-panel .btn-chip').first().click();
    const stillInvalid = await page.evaluate(() => document.querySelectorAll('#form-step-2 [aria-invalid="true"]').length);
    assert.equal(stillInvalid, 0, 'fields stay marked as wrong after they are corrected');
  }));

  it('fits everything on the card picture, on a phone with 130% text and on a desktop', async () => {
    for (const [viewport, clicks] of [[{ width: 320, height: 700 }, 2], [{ width: 1280, height: 900 }, 0]]) {
      await withPage({ viewport, reducedMotion: 'reduce' }, async page => {
        for (let i = 0; i < clicks; i++) await page.click('#btn-font-increase');
        await fillCustomer(page);
        await page.locator('.test-cards-panel .btn-chip').first().click();
        const outside = await page.evaluate(() => {
          const card = document.querySelector('.card-front').getBoundingClientRect();
          return [...document.querySelectorAll('.card-front .pan-group, .card-front .card-micro-label, #card-display-name, #card-display-expiry')].filter(e => {
            const box = e.getBoundingClientRect();
            return box.left < card.left || box.right > card.right || box.top < card.top || box.bottom > card.bottom;
          }).map(e => e.textContent);
        });
        assert.deepEqual(outside, [], `cut off at ${viewport.width}px`);
        const gaps = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('.card-front .pan-group')].map(e => e.getBoundingClientRect());
          return boxes.slice(1).map((box, i) => box.left - boxes[i].right);
        });
        assert.ok(gaps.every(gap => gap > 2), `number groups run together at ${viewport.width}px: ${gaps}`);
      });
    }
  });

  it('groups an American Express number 4-6-5 on the card picture', () => withPage({}, async page => {
    await fillCustomer(page);
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.pan-group')].map(e => e.textContent).join(' '));
    await page.fill('#card-number', '3782822');
    assert.equal(await shown(), '3782 822••• •••••');
    await page.fill('#card-number', '378282246310005');
    assert.equal(await shown(), '3782 822463 10005');
  }));

  it('asks for a 4-digit CVV for American Express before anything is sent', () => withPage({}, async page => {
    await fillCustomer(page);
    await page.fill('#card-number', '378282246310005');
    await page.fill('#card-expiry', '12/28');
    await page.fill('#card-cvv', '123');
    await page.click('#btn-to-step-3');
    assert.equal(await page.getAttribute('#card-cvv', 'aria-invalid'), 'true');
    await page.fill('#card-cvv', '1234');
    await page.click('#btn-to-step-3');
    assert.equal(await page.isVisible('#step-3-container'), true);
  }));

  it('keeps focus inside the receipt dialog, closes on Escape and returns focus', () => withPage({}, async page => {
    const opener = page.locator('.btn-view-receipt').first();
    await opener.focus();
    await page.keyboard.press('Enter');
    await page.waitForSelector('#receipt-modal:not([hidden])');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'btn-close-modal');
    for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      assert.equal(await page.evaluate(() => document.getElementById('receipt-modal').contains(document.activeElement)), true);
    }
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#receipt-modal'), false);
    assert.equal(await opener.evaluate(el => el === document.activeElement), true);
  }));

  for (const [how, options, click] of [['No Motion button', {}, true], ['system setting', { reducedMotion: 'reduce' }, false]]) {
    it(`stops transitions and smooth scrolling with the ${how}`, () => withPage(options, async page => {
      if (click) await page.click('#btn-toggle-motion');
      const moving = await page.evaluate(() => {
        const slow = [...document.querySelectorAll('*')].filter(e => getComputedStyle(e).transitionDuration.split(',').some(d => parseFloat(d) > 0.001));
        if (getComputedStyle(document.documentElement).scrollBehavior === 'smooth') slow.push({ className: 'smooth scrolling' });
        return slow.map(e => e.className || e.id);
      });
      assert.deepEqual(moving, []);
    }));
  }

  it('widens letter, word and line spacing with the reading spacing button', () => withPage({}, async page => {
    const spacing = () => page.evaluate(() => {
      const s = getComputedStyle(document.querySelector('.step-subtitle'));
      return [s.letterSpacing, s.wordSpacing, s.lineHeight].map(v => parseFloat(v) || 0);
    });
    const normal = await spacing();
    await page.click('#btn-toggle-dyslexia');
    (await spacing()).forEach((value, i) => assert.ok(value > normal[i], `spacing ${i} went from ${normal[i]} to ${value}`));
  }));

  it('turns high contrast on by itself when the system asks for more contrast', () => withPage({ contrast: 'more' }, async page => {
    assert.equal(await page.getAttribute('#btn-toggle-contrast', 'aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(0, 0, 0)');
  }));

  // axe-core reads the live page. High contrast mode must also reach 7:1, the stricter AAA contrast rule.
  for (const [mode, rules] of [['normal', []], ['high contrast', ['color-contrast-enhanced']]]) {
    it(`has no WCAG 2.0/2.1 A or AA problem that axe-core can detect${rules.length ? ', and no text below 7:1' : ''}, in ${mode} mode`, () => withPage({ reducedMotion: 'reduce' }, async page => {
      if (mode === 'high contrast') await page.click('#btn-toggle-contrast');
      await page.evaluate(axeSource);
      const found = [];
      const check = async where => {
        const { violations, passes } = await page.evaluate(async ([tags, extra]) => {
          const ids = window.axe.getRules(tags).map(r => r.ruleId).concat(extra);
          return window.axe.run(document, { runOnly: { type: 'rule', values: [...new Set(ids)] } });
        }, [AXE_TAGS, rules]);
        for (const id of ['color-contrast', ...rules]) assert.ok(passes.some(p => p.id === id), `${id} did not run on ${where}`);
        for (const v of violations) for (const node of v.nodes) found.push(`${where}: ${v.id} on ${node.target.join(' ')} ${node.any[0]?.data?.contrastRatio ?? ''}`);
      };
      await page.click('#btn-to-step-2');
      await check('step 1 with errors');
      await onEveryStep(page, check);
      await openReceiptDialog(page);
      await check('receipt dialog');
      assert.deepEqual(found, []);
    }));
  }

  it('shows the demo warning on every step', () => withPage({}, async page => {
    await onEveryStep(page, async step => {
      assert.equal(await page.isVisible('#demo-notice'), true, step);
      assert.match(await page.textContent('#demo-notice'), /demo[\s\S]*never enter a real card/i);
    });
  }));

  it('prints the receipt without the rest of the page', () => withPage({}, async page => {
    await fillCustomer(page);
    await useDemoCard(page);
    await pay(page);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.isVisible('#instant-receipt'), true);
    for (const hidden of ['.app-header', '.transactions-section', '.order-summary-card', '.app-footer']) {
      assert.equal(await page.isVisible(hidden), false, `${hidden} is printed`);
    }
    await page.emulateMedia({ media: 'screen' });
    await openReceiptDialog(page);
    await page.emulateMedia({ media: 'print' });
    assert.equal(await page.isVisible('#modal-receipt-content'), true);
    assert.equal(await page.isVisible('main'), false, 'the page behind the dialog is printed');
  }));
});
