# Checkout Demo

[![Tests](../../actions/workflows/tests.yml/badge.svg)](../../actions/workflows/tests.yml)

A demo checkout page with a simulated payment API, built with Express and plain HTML, CSS and JavaScript.

**It takes no real payments. Never enter a real card.** It is not connected to any bank or card network, and it is not made or approved by any card company.

This project was built with AI help.

## Run it

You need [Node.js](https://nodejs.org). The automated tests run on versions 22, 24 and 26.

```bash
npm install
npm start
```

Then open http://localhost:3000. On step 2, use one of the demo card buttons. The one marked "Declined card" uses CVV 000, which always gets a simulated decline.

## What it does

- A four-step checkout: customer details, card, review, receipt.
- Checks the card number (Luhn formula), expiry date and CVV in the browser, and again on the server.
- Recognises Visa, Mastercard, American Express and Discover numbers from their first digits.
- Shows prices in USD, EUR, GBP and INR, using fixed example rates.
- Lists transactions with search, a status filter and pages. The list starts with made-up sample rows.

## How a simulated payment works

```mermaid
sequenceDiagram
    participant Page
    participant Server
    Page->>Server: POST /api/v1/tokenize (card number, name, expiry, CVV)
    Server-->>Page: A random token and the last four digits
    Note over Page,Server: The page clears the card number and CVV. The server never stored them.
    Page->>Server: POST /api/v1/authorize (token, amountCents, currency, Idempotency-Key)
    Server-->>Page: Simulated result and a demo receipt
```

- **Card data.** The server checks the card number and CVV, then drops them. It keeps the name, expiry date, last four digits and a keyed hash of the number, which it uses to spot repeated payments. The key is in the same process, so the hash is not a security guarantee.
- **Tokens** work for 15 minutes and can be used more than once.
- **Amounts** are whole cents. `14999` means $149.99, and the same field holds pence and paise.
- **Paying twice.** A second request with the same idempotency key gets the first result back, even if its other fields differ. The page uses one key per checkout.
- **Risk rules** are made up for the demo. Anything over the equivalent of $10,000 is held for review. More than five payments with one card in a minute raises the score.
- **Storage** is memory only. Everything is lost when the server restarts, and two copies of the server share nothing.
- **Live site.** Vercel can run several copies of the server at once. When people pay at the same moment, a payment can fail with "Token not found", and a repeated idempotency key may not be recognised. Fixing this needs storage that all the copies share.

## API

`npm test` runs the JSON examples below against the server.

### POST /api/v1/tokenize

```json
{
  "cardNumber": "4000123456789017",
  "cardholderName": "Jane Doe",
  "expiry": "12/28",
  "cvv": "123"
}
```

Answers `201`:

```json
{
  "success": true,
  "token": "tok_demo_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c",
  "cardSummary": {
    "brand": "Visa",
    "last4": "9017",
    "maskedPan": "•••• •••• •••• 9017",
    "cardholderName": "Jane Doe",
    "expiryMonth": "12",
    "expiryYear": "2028"
  }
}
```

### POST /api/v1/authorize

Send the idempotency key as an `Idempotency-Key` header or as `idempotencyKey` in the body.

```json
{
  "token": "tok_demo_7f8a9b0c1d2e3f4a5b6c7d8e9f0a1b2c",
  "amountCents": 14999,
  "currency": "USD",
  "idempotencyKey": "order-1234",
  "customerEmail": "jane@example.com"
}
```

Answers `200` when authorized, `202` when held for review and `402` when declined. A replay answers `200` with the header `X-Idempotency-Replay: true`.

```json
{
  "success": true,
  "status": "AUTHORIZED",
  "transactionId": "txn_8f9a2b1c3d4e5f60",
  "isIdempotencyReplay": false,
  "receipt": {
    "financials": {
      "subtotalCents": 14999,
      "processingFeeCents": 0,
      "taxCents": 0,
      "totalCents": 14999,
      "currency": "USD",
      "formattedTotal": "$149.99"
    }
  }
}
```

`telemetry.latencyMs` in the answer is the measured time spent in the authorize step on the server. It does not include the network.

### GET /api/v1/transactions

Takes `page`, `limit`, `status` and `search`. Anyone can call it, so it leaves out tokens, idempotency keys, emails and addresses.

### GET /api/v1/health

Answers with the status, version and how long the server has been running.

## Tests

| Command | What it checks |
|---|---|
| `npm test` | Card checks, money, the API, and the text of the HTML file |
| `npm run smoke` | The real page in Chrome or Edge, whichever is installed |
| `npm run lint` | ESLint |

The smoke test pays in all four currencies, then checks that:

- the page never scrolls sideways on a 320px wide screen, at 100%, 115% or 130% text size
- the high contrast, wide spacing, no motion and text size settings change the page
- every control reached with the Tab key on the first screen has a visible outline
- the receipt dialog keeps focus inside it, closes with Escape and gives focus back
- wrong fields get `aria-invalid` and a linked message
- [axe-core](https://github.com/dequelabs/axe-core) finds none of the WCAG 2.0 and 2.1 A and AA problems it can detect, on every step and in the receipt dialog
- in high contrast mode, axe-core finds no text below a 7:1 contrast ratio

### What has not been tested

- **No one has tested this page with a screen reader**, or with people who use assistive technology.
- It has not been audited against WCAG or Section 508. Automated tools find only some accessibility problems, and axe-core can't judge the text on the card picture.
- It has not been tested in Safari or Firefox, on a real phone, or under load.
- It has had no security review. Don't use it as a starting point for real payments.
