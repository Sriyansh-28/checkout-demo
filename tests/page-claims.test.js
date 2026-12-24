/**
 * Keeps the project from claiming things it can't back up, or looking like someone else's product.
 */

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function filesIn(folder) {
  return fs.readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
}

const shipped = [...filesIn('api'), ...filesIn('public'), ...filesIn('src'), 'server.js', 'package.json', 'package-lock.json', 'vercel.json', 'README.md'];
const page = read('public/index.html');

describe('Name', () => {
  it('uses the old name nowhere', () => {
    assert.deepEqual(shipped.filter(file => /visa\s*pay/i.test(read(file))), []);
  });

  it('mentions Visa only where the code works out which network a card number belongs to', () => {
    const allowed = ['src/validators/cardValidator.js', 'public/js/luhn.js', 'public/css/styles.css', 'src/services/transactionStore.js', 'README.md'];
    assert.deepEqual(shipped.filter(file => /visa/i.test(read(file)) && !allowed.includes(file)), []);
    assert.equal(/visa/i.test(page), false);
  });

  it('is the same in package.json, the lockfile, the page and the API', () => {
    const pkg = JSON.parse(read('package.json'));
    assert.equal(pkg.name, 'checkout-demo');
    assert.equal(JSON.parse(read('package-lock.json')).name, pkg.name);
    assert.match(page, /<title>Checkout Demo\b/);
    assert.match(page, /<h1[^>]*>Checkout Demo<\/h1>/);
    assert.match(read('server.js'), /service: 'Checkout Demo'/);
  });

  it('names the real author', () => {
    assert.match(JSON.parse(read('package.json')).author, /^Sriyansh\b/);
  });
});

describe('Demo notice', () => {
  it('is on the page, before the first form', () => {
    const notice = page.indexOf('id="demo-notice"');
    assert.ok(notice > 0 && notice < page.indexOf('<form'));
    const text = page.slice(notice, page.indexOf('</p>', notice)).replace(/<[^>]+>/g, '');
    assert.match(text, /demo/i);
    assert.match(text, /never enter a real card/i);
  });

  it('is repeated in the description of the card number field', () => {
    const input = page.match(/<input[^>]*id="card-number"[^>]*>/)[0];
    const ids = input.match(/aria-describedby="([^"]+)"/)[1].split(' ');
    const description = ids.map(id => page.match(new RegExp(`id="${id}"[^>]*>([^<]*)`))[1]).join(' ');
    assert.match(description, /never enter a real card/i);
  });

  it('stops the browser from offering saved cards', () => {
    for (const id of ['cardholder-name', 'card-number', 'card-expiry', 'card-cvv']) {
      assert.match(page.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`))[0], /autocomplete="off"/, id);
    }
  });
});

describe('Claims', () => {
  it('does not say anything about the page that nothing here can back up', () => {
    const unsupported = /section 508|wcag|\baaa\b|pci|production.grade|certified|complian|guarantee|liability|encrypt|verified|official|zero.pan|real.time exchange|card network receipt|\b1-800\b/i;
    const found = [...filesIn('public'), ...filesIn('src'), ...filesIn('api'), 'server.js', 'package.json']
      .flatMap(file => read(file).split('\n').map((line, i) => [file, i + 1, line.trim()]))
      .filter(([, , line]) => unsupported.test(line))
      .map(([file, number, line]) => `${file}:${number}: ${line.slice(0, 100)}`);
    assert.deepEqual(found, []);
  });

  it('only documents commands that exist', () => {
    const { scripts } = JSON.parse(read('package.json'));
    const documented = [...read('README.md').matchAll(/npm (?:run )?([a-z:]+)/g)].map(m => m[1]).filter(name => !['install', 'ci'].includes(name));
    assert.ok(documented.length > 0);
    for (const name of documented) assert.ok(scripts[name], `README mentions "npm run ${name}"`);
  });
});
