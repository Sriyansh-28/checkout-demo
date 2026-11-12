/**
 * VisaPay Flow - Core Application Controller
 * Manages Multi-Step Checkout Flow, Real-time Validation, Cart Conversion, and Transaction Table.
 */

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Controllers
  if (window.VisaCardPreview) window.VisaCardPreview.init();
  if (window.VisaA11y) window.VisaA11y.init();

  const state = {
    currentStep: 1,
    baseAmountUsd: 149.99,
    currentCurrency: 'USD',
    rates: {
      USD: { rate: 1.0, symbol: '$', code: 'USD' },
      EUR: { rate: 0.92, symbol: '€', code: 'EUR' },
      GBP: { rate: 0.79, symbol: '£', code: 'GBP' },
      INR: { rate: 86.2, symbol: '₹', code: 'INR' }
    },
    customer: {
      name: '',
      email: '',
      street: '',
      city: '',
      state: '',
      postalCode: '',
      country: 'US'
    },
    payment: {
      cardholderName: '',
      cardNumber: '',
      expiry: '',
      cvv: '',
      token: null,
      brand: 'Visa',
      last4: '4242'
    },
    txPagination: {
      page: 1,
      limit: 5,
      status: 'ALL',
      search: ''
    }
  };

  /* ==========================================================================
     DOM Element References
     ========================================================================== */

  // Steps
  const stepContainers = {
    1: document.getElementById('step-1-container'),
    2: document.getElementById('step-2-container'),
    3: document.getElementById('step-3-container'),
    4: document.getElementById('step-4-container')
  };

  const progressItems = {
    1: document.getElementById('progress-step-1'),
    2: document.getElementById('progress-step-2'),
    3: document.getElementById('progress-step-3'),
    4: document.getElementById('progress-step-4')
  };

  // Forms & Buttons
  const formStep1 = document.getElementById('form-step-1');
  const formStep2 = document.getElementById('form-step-2');
  const btnBackTo1 = document.getElementById('btn-back-to-step-1');
  const btnBackTo2 = document.getElementById('btn-back-to-step-2');
  const btnEditCustomer = document.getElementById('btn-edit-customer');
  const btnEditPayment = document.getElementById('btn-edit-payment');
  const btnSubmitAuth = document.getElementById('btn-submit-authorization');
  const authBtnSpinner = document.getElementById('auth-btn-spinner');
  const authBtnLabel = document.getElementById('auth-btn-label');
  const btnNewCheckout = document.getElementById('btn-new-checkout');
  const btnPrintReceipt = document.getElementById('btn-print-receipt');

  // Currency & Cart
  const currencySelect = document.getElementById('currency-select');
  const cartItemPrice = document.getElementById('cart-item-price');
  const summarySubtotal = document.getElementById('summary-subtotal');
  const summaryTotal = document.getElementById('summary-total');

  // Payment Inputs
  const inputCardName = document.getElementById('cardholder-name');
  const inputCardNum = document.getElementById('card-number');
  const inputCardExp = document.getElementById('card-expiry');
  const inputCardCvv = document.getElementById('card-cvv');
  const luhnIndicator = document.getElementById('luhn-indicator');
  const cardLuhnStatus = document.getElementById('card-luhn-status');
  const cardBrandBadge = document.getElementById('card-brand-badge');
  const cardBrandText = document.getElementById('card-brand-text');

  // Transactions Table
  const txTableBody = document.getElementById('tx-table-body');
  const txSearchInput = document.getElementById('tx-search-input');
  const txStatusFilter = document.getElementById('tx-status-filter');
  const btnRefreshTxs = document.getElementById('btn-refresh-txs');
  const btnPrevPage = document.getElementById('btn-prev-page');
  const btnNextPage = document.getElementById('btn-next-page');
  const paginationInfo = document.getElementById('pagination-info');
  const paginationCurrentPage = document.getElementById('pagination-current-page');

  // Modal
  const receiptModal = document.getElementById('receipt-modal');
  const modalReceiptContent = document.getElementById('modal-receipt-content');
  const btnCloseModal = document.getElementById('btn-close-modal');
  const btnModalDone = document.getElementById('btn-modal-done');
  const btnModalPrint = document.getElementById('btn-modal-print');

  /* ==========================================================================
     Currency Calculation
     ========================================================================== */

  function getConvertedAmount() {
    const curr = state.rates[state.currentCurrency] || state.rates.USD;
    const amount = (state.baseAmountUsd * curr.rate).toFixed(2);
    return {
      amount: parseFloat(amount),
      formatted: `${curr.symbol}${amount}`,
      formattedWithCode: `${curr.symbol}${amount} ${curr.code}`
    };
  }

  function updateCurrencyUI() {
    const converted = getConvertedAmount();
    if (cartItemPrice) cartItemPrice.textContent = converted.formatted;
    if (summarySubtotal) summarySubtotal.textContent = converted.formatted;
    if (summaryTotal) summaryTotal.textContent = converted.formattedWithCode;

    const revChargeTotal = document.getElementById('rev-charge-total');
    if (revChargeTotal) revChargeTotal.textContent = converted.formattedWithCode;

    if (window.VisaA11y) {
      window.VisaA11y.announcePolite(`Currency switched to ${state.currentCurrency}. Total updated to ${converted.formattedWithCode}.`);
    }
  }

  if (currencySelect) {
    currencySelect.addEventListener('change', (e) => {
      state.currentCurrency = e.target.value;
      updateCurrencyUI();
    });
  }

  /* ==========================================================================
     Step Wizard Navigation
     ========================================================================== */

  function goToStep(targetStep) {
    if (targetStep < 1 || targetStep > 4) return;

    // Toggle active container
    Object.keys(stepContainers).forEach(key => {
      const container = stepContainers[key];
      if (parseInt(key, 10) === targetStep) {
        container.removeAttribute('hidden');
        container.classList.add('active');
      } else {
        container.setAttribute('hidden', '');
        container.classList.remove('active');
      }
    });

    // Update progress navigation items
    Object.keys(progressItems).forEach(key => {
      const item = progressItems[key];
      const stepNum = parseInt(key, 10);
      item.classList.remove('active', 'completed');
      item.removeAttribute('aria-current');

      if (stepNum === targetStep) {
        item.classList.add('active');
        item.setAttribute('aria-current', 'step');
      } else if (stepNum < targetStep) {
        item.classList.add('completed');
      }
    });

    state.currentStep = targetStep;

    // Announce step switch to screen reader
    const stepNames = {
      1: 'Step 1: Customer Information and Delivery Address',
      2: 'Step 2: Payment Method and Virtual Card Entry',
      3: 'Step 3: Review Order and Authorize',
      4: 'Step 4: Digital Receipt and Confirmation'
    };

    if (window.VisaA11y) {
      window.VisaA11y.announcePolite(`${stepNames[targetStep]} active.`);
    }

    // Shift keyboard focus to step container heading
    const heading = document.getElementById(`step-${targetStep}-heading`);
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus();
    }
  }

  /* ==========================================================================
     Step 1 Validation & Submission
     ========================================================================== */

  function validateStep1() {
    let isValid = true;

    const fields = [
      { id: 'customer-name', name: 'Full Name', check: v => v.trim().length >= 2, err: 'Please enter your full legal name.' },
      { id: 'customer-email', name: 'Email Address', check: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), err: 'Please enter a valid email address.' },
      { id: 'street-address', name: 'Street Address', check: v => v.trim().length >= 5, err: 'Please enter a valid street address.' },
      { id: 'city-input', name: 'City', check: v => v.trim().length >= 2, err: 'Please enter your city.' },
      { id: 'state-input', name: 'State', check: v => v.trim().length >= 2, err: 'Please enter your state or province.' },
      { id: 'postal-code', name: 'Postal Code', check: v => /^[a-zA-Z0-9\s-]{3,10}$/.test(v.trim()), err: 'Please enter a valid postal/zip code.' }
    ];

    fields.forEach(field => {
      const input = document.getElementById(field.id);
      const errorSpan = document.getElementById(`${field.id}-error`);
      if (!input || !errorSpan) return;

      if (!field.check(input.value)) {
        isValid = false;
        input.classList.add('is-invalid');
        input.setAttribute('aria-invalid', 'true');
        errorSpan.textContent = field.err;
      } else {
        input.classList.remove('is-invalid');
        input.classList.add('is-valid');
        input.setAttribute('aria-invalid', 'false');
        errorSpan.textContent = '';
      }
    });

    if (!isValid && window.VisaA11y) {
      window.VisaA11y.announceAssertive('Form contains errors. Please check the marked fields.');
    }

    return isValid;
  }

  if (formStep1) {
    formStep1.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!validateStep1()) return;

      // Save customer state
      state.customer = {
        name: document.getElementById('customer-name').value.trim(),
        email: document.getElementById('customer-email').value.trim(),
        street: document.getElementById('street-address').value.trim(),
        city: document.getElementById('city-input').value.trim(),
        state: document.getElementById('state-input').value.trim(),
        postalCode: document.getElementById('postal-code').value.trim(),
        country: document.getElementById('country-select').value
      };

      // Auto-populate cardholder name if empty
      if (inputCardName && !inputCardName.value.trim()) {
        inputCardName.value = state.customer.name;
        if (window.VisaCardPreview) window.VisaCardPreview.updateName(state.customer.name);
      }

      goToStep(2);
    });
  }

  /* ==========================================================================
     Step 2: Real-Time Luhn Algorithm, Card Formatting & Preview Sync
     ========================================================================== */

  // 1. Cardholder Name Sync
  if (inputCardName) {
    inputCardName.addEventListener('input', (e) => {
      const val = e.target.value;
      if (window.VisaCardPreview) window.VisaCardPreview.updateName(val);
      document.getElementById('cardholder-name-error').textContent = '';
      inputCardName.classList.remove('is-invalid');
    });
  }

  // 2. Card Number Real-Time Luhn Algorithm Check
  if (inputCardNum) {
    inputCardNum.addEventListener('input', (e) => {
      const raw = e.target.value;
      const clean = window.VisaLuhn.sanitizeCardNumber(raw);
      const formatted = window.VisaLuhn.formatCardNumber(clean);
      e.target.value = formatted;

      // Update 3D card preview
      if (window.VisaCardPreview) window.VisaCardPreview.updateNumber(formatted);

      // Detect Brand
      const brandInfo = window.VisaLuhn.detectCardBrand(clean);
      if (cardBrandText) cardBrandText.textContent = brandInfo.brand;
      if (cardBrandBadge) {
        cardBrandBadge.className = `brand-badge brand-${brandInfo.code}`;
      }

      // Luhn Check if 13-19 digits
      const errorSpan = document.getElementById('card-number-error');
      if (clean.length >= 13) {
        const isLuhnValid = window.VisaLuhn.validateLuhn(clean);
        if (isLuhnValid) {
          inputCardNum.classList.remove('is-invalid');
          inputCardNum.classList.add('is-valid');
          inputCardNum.setAttribute('aria-invalid', 'false');
          if (luhnIndicator) luhnIndicator.textContent = '✓';
          if (cardLuhnStatus) {
            cardLuhnStatus.textContent = 'Luhn Check: Valid';
            cardLuhnStatus.className = 'luhn-badge valid';
          }
          if (errorSpan) errorSpan.textContent = '';
        } else {
          inputCardNum.classList.add('is-invalid');
          inputCardNum.classList.remove('is-valid');
          inputCardNum.setAttribute('aria-invalid', 'true');
          if (luhnIndicator) luhnIndicator.textContent = '✗';
          if (cardLuhnStatus) {
            cardLuhnStatus.textContent = 'Luhn Check: Invalid Checksum';
            cardLuhnStatus.className = 'luhn-badge invalid';
          }
          if (errorSpan) errorSpan.textContent = 'Card number checksum is invalid.';
        }
      } else {
        inputCardNum.classList.remove('is-valid', 'is-invalid');
        inputCardNum.removeAttribute('aria-invalid');
        if (luhnIndicator) luhnIndicator.textContent = '';
        if (cardLuhnStatus) {
          cardLuhnStatus.textContent = clean.length > 0 ? `Digits: ${clean.length}/16` : '';
          cardLuhnStatus.className = 'luhn-badge';
        }
        if (errorSpan) errorSpan.textContent = '';
      }
    });

    inputCardNum.addEventListener('blur', () => {
      const clean = window.VisaLuhn.sanitizeCardNumber(inputCardNum.value);
      if (clean.length > 0 && !window.VisaLuhn.validateLuhn(clean)) {
        if (window.VisaA11y) {
          window.VisaA11y.announceAssertive('Alert: Card number failed Luhn checksum validation.');
        }
      }
    });
  }

  // 3. Expiration Date Formatting & Sync
  if (inputCardExp) {
    inputCardExp.addEventListener('input', (e) => {
      const formatted = window.VisaLuhn.formatExpiry(e.target.value);
      e.target.value = formatted;
      if (window.VisaCardPreview) window.VisaCardPreview.updateExpiry(formatted);

      const errorSpan = document.getElementById('card-expiry-error');
      if (formatted.length === 5) {
        if (!window.VisaLuhn.validateExpiry(formatted)) {
          inputCardExp.classList.add('is-invalid');
          inputCardExp.setAttribute('aria-invalid', 'true');
          if (errorSpan) errorSpan.textContent = 'Card has expired or month is invalid.';
        } else {
          inputCardExp.classList.remove('is-invalid');
          inputCardExp.classList.add('is-valid');
          inputCardExp.setAttribute('aria-invalid', 'false');
          if (errorSpan) errorSpan.textContent = '';
        }
      }
    });
  }

  // 4. CVV Masking & Preview Sync
  if (inputCardCvv) {
    inputCardCvv.addEventListener('input', (e) => {
      const clean = e.target.value.replace(/\D/g, '');
      e.target.value = clean;
      if (window.VisaCardPreview) window.VisaCardPreview.updateCvv(clean);

      const errorSpan = document.getElementById('card-cvv-error');
      if (clean.length >= 3) {
        inputCardCvv.classList.remove('is-invalid');
        inputCardCvv.classList.add('is-valid');
        inputCardCvv.setAttribute('aria-invalid', 'false');
        if (errorSpan) errorSpan.textContent = '';
      }
    });
  }

  // Quick Demo Test Card Fill Buttons
  const testCardButtons = document.querySelectorAll('.test-cards-panel .btn-chip');
  testCardButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const pan = btn.getAttribute('data-test-pan');
      const name = btn.getAttribute('data-test-name');
      const exp = btn.getAttribute('data-test-exp');
      const cvv = btn.getAttribute('data-test-cvv');

      if (inputCardNum) {
        inputCardNum.value = pan;
        inputCardNum.dispatchEvent(new Event('input'));
      }
      if (inputCardName) {
        inputCardName.value = name;
        inputCardName.dispatchEvent(new Event('input'));
      }
      if (inputCardExp) {
        inputCardExp.value = exp;
        inputCardExp.dispatchEvent(new Event('input'));
      }
      if (inputCardCvv) {
        inputCardCvv.value = cvv;
        inputCardCvv.dispatchEvent(new Event('input'));
      }

      if (window.VisaA11y) {
        window.VisaA11y.announcePolite(`Test card details loaded for ${name}.`);
      }
    });
  });

  // Step 2 Form Submission
  function validateStep2() {
    let isValid = true;

    // Cardholder Name
    if (!inputCardName.value.trim() || inputCardName.value.trim().length < 2) {
      isValid = false;
      inputCardName.classList.add('is-invalid');
      document.getElementById('cardholder-name-error').textContent = 'Please enter cardholder full name.';
    }

    // Card Number Luhn Check
    const cleanPan = window.VisaLuhn.sanitizeCardNumber(inputCardNum.value);
    if (!window.VisaLuhn.validateLuhn(cleanPan)) {
      isValid = false;
      inputCardNum.classList.add('is-invalid');
      document.getElementById('card-number-error').textContent = 'Please enter a valid card number passing Luhn checksum.';
    }

    // Expiry Check
    if (!window.VisaLuhn.validateExpiry(inputCardExp.value)) {
      isValid = false;
      inputCardExp.classList.add('is-invalid');
      document.getElementById('card-expiry-error').textContent = 'Please enter a valid expiration date (MM/YY).';
    }

    // CVV Check
    if (!inputCardCvv.value.trim() || inputCardCvv.value.trim().length < 3) {
      isValid = false;
      inputCardCvv.classList.add('is-invalid');
      document.getElementById('card-cvv-error').textContent = 'Please enter a 3 or 4 digit security code.';
    }

    if (!isValid && window.VisaA11y) {
      window.VisaA11y.announceAssertive('Please fix the highlighted card payment errors.');
    }

    return isValid;
  }

  if (formStep2) {
    formStep2.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!validateStep2()) return;

      const cleanPan = window.VisaLuhn.sanitizeCardNumber(inputCardNum.value);
      state.payment = {
        cardholderName: inputCardName.value.trim(),
        cardNumber: cleanPan,
        expiry: inputCardExp.value.trim(),
        cvv: inputCardCvv.value.trim(),
        brand: window.VisaLuhn.detectCardBrand(cleanPan).brand,
        last4: cleanPan.slice(-4)
      };

      // Populate Step 3 Review Screen
      const revCustomerName = document.getElementById('rev-customer-name');
      const revCustomerEmail = document.getElementById('rev-customer-email');
      const revCustomerAddress = document.getElementById('rev-customer-address');
      const revCardMasked = document.getElementById('rev-card-masked');
      const revCardName = document.getElementById('rev-card-name');
      const revCardExpiry = document.getElementById('rev-card-expiry');
      const revChargeTotal = document.getElementById('rev-charge-total');

      if (revCustomerName) revCustomerName.textContent = state.customer.name;
      if (revCustomerEmail) revCustomerEmail.textContent = state.customer.email;
      if (revCustomerAddress) {
        revCustomerAddress.textContent = `${state.customer.street}, ${state.customer.city}, ${state.customer.state} ${state.customer.postalCode}`;
      }
      if (revCardMasked) revCardMasked.textContent = `${state.payment.brand} ending in •••• ${state.payment.last4}`;
      if (revCardName) revCardName.textContent = state.payment.cardholderName.toUpperCase();
      if (revCardExpiry) revCardExpiry.textContent = state.payment.expiry;
      if (revChargeTotal) revChargeTotal.textContent = getConvertedAmount().formattedWithCode;

      goToStep(3);
    });
  }

  // Back Navigation & Edit Buttons
  if (btnBackTo1) btnBackTo1.addEventListener('click', () => goToStep(1));
  if (btnBackTo2) btnBackTo2.addEventListener('click', () => goToStep(2));
  if (btnEditCustomer) btnEditCustomer.addEventListener('click', () => goToStep(1));
  if (btnEditPayment) btnEditPayment.addEventListener('click', () => goToStep(2));

  /* ==========================================================================
     Step 3: Authorization Submission & Tokenization Pipeline
     ========================================================================== */

  if (btnSubmitAuth) {
    btnSubmitAuth.addEventListener('click', async () => {
      // Set button loading state
      btnSubmitAuth.disabled = true;
      if (authBtnSpinner) authBtnSpinner.classList.remove('sr-only');
      if (authBtnLabel) authBtnLabel.textContent = 'Encrypting & Authorizing...';

      if (window.VisaA11y) {
        window.VisaA11y.announcePolite('Encrypting card data and dispatching authorization request to Visa network.');
      }

      try {
        // Step A: Tokenize Card Data
        const tokenRes = await window.VisaPaymentAPI.tokenizeCard({
          cardNumber: state.payment.cardNumber,
          cardholderName: state.payment.cardholderName,
          expiry: state.payment.expiry,
          cvv: state.payment.cvv
        });

        if (!tokenRes.ok || !tokenRes.data.success) {
          throw new Error(tokenRes.data.error || 'Card tokenization failed.');
        }

        const token = tokenRes.data.token;
        const converted = getConvertedAmount();

        // Step B: Authorize Payment with Idempotency Key
        const idempotencyKey = `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        const authRes = await window.VisaPaymentAPI.authorizePayment({
          token,
          amount: converted.amount,
          currency: state.currentCurrency,
          idempotencyKey,
          customerEmail: state.customer.email,
          billingAddress: {
            street: state.customer.street,
            city: state.customer.city,
            state: state.customer.state,
            postalCode: state.customer.postalCode,
            country: state.customer.country
          },
          items: [
            { id: 'visa_cloud_ent', name: 'VisaPay Cloud Enterprise Subscription', quantity: 1, unitPrice: converted.amount }
          ]
        });

        if (!authRes.ok || !authRes.data.success) {
          const errMsg = authRes.data.declineReason || authRes.data.error || 'Payment authorization was declined.';
          alert(`Transaction Declined: ${errMsg}`);
          if (window.VisaA11y) {
            window.VisaA11y.announceAssertive(`Payment Authorization Failed: ${errMsg}`);
          }
          btnSubmitAuth.disabled = false;
          if (authBtnSpinner) authBtnSpinner.classList.add('sr-only');
          if (authBtnLabel) authBtnLabel.textContent = 'Authorize Payment Now';
          return;
        }

        // Step C: Render Instant Digital Receipt on Step 4
        const receipt = authRes.data.receipt;
        populateDigitalReceipt(receipt);

        goToStep(4);
        if (window.VisaA11y) {
          window.VisaA11y.announcePolite('Success! Payment authorized. Your verified digital receipt is displayed.');
        }

        // Refresh transaction table to show latest entry
        loadTransactions();

      } catch (err) {
        alert(`Payment error: ${err.message}`);
        if (window.VisaA11y) {
          window.VisaA11y.announceAssertive(`Payment Error: ${err.message}`);
        }
      } finally {
        btnSubmitAuth.disabled = false;
        if (authBtnSpinner) authBtnSpinner.classList.add('sr-only');
        if (authBtnLabel) authBtnLabel.textContent = 'Authorize Payment Now';
      }
    });
  }

  function populateDigitalReceipt(receipt) {
    if (!receipt) return;
    const recNumber = document.getElementById('rec-number');
    const recTimestamp = document.getElementById('rec-timestamp');
    const recTxnId = document.getElementById('rec-txn-id');
    const recAuthCode = document.getElementById('rec-auth-code');
    const recRrn = document.getElementById('rec-rrn');
    const recCardInfo = document.getElementById('rec-card-info');
    const recSubtotal = document.getElementById('rec-subtotal');
    const recTotal = document.getElementById('rec-total');
    const recCardholder = document.getElementById('rec-cardholder-name');
    const recEmail = document.getElementById('rec-customer-email');

    if (recNumber) recNumber.textContent = receipt.receiptNumber;
    if (recTimestamp) recTimestamp.textContent = new Date(receipt.paymentDetails.timestamp).toLocaleString();
    if (recTxnId) recTxnId.textContent = receipt.paymentDetails.transactionId;
    if (recAuthCode) recAuthCode.textContent = receipt.paymentDetails.authCode;
    if (recRrn) recRrn.textContent = receipt.paymentDetails.networkRrn;
    if (recCardInfo) recCardInfo.textContent = `${receipt.paymentDetails.cardBrand} •••• ${receipt.paymentDetails.cardLast4}`;
    if (recSubtotal) recSubtotal.textContent = receipt.financials.formattedTotal;
    if (recTotal) recTotal.textContent = `${receipt.financials.formattedTotal} ${receipt.financials.currency}`;
    if (recCardholder) recCardholder.textContent = receipt.paymentDetails.cardholderName;
    if (recEmail) recEmail.textContent = receipt.billing.customerEmail;
  }

  // Print Receipt Button
  if (btnPrintReceipt) {
    btnPrintReceipt.addEventListener('click', () => {
      window.print();
    });
  }

  // Start New Checkout Button
  if (btnNewCheckout) {
    btnNewCheckout.addEventListener('click', () => {
      if (formStep1) formStep1.reset();
      if (formStep2) formStep2.reset();
      if (window.VisaCardPreview) {
        window.VisaCardPreview.updateNumber('');
        window.VisaCardPreview.updateName('');
        window.VisaCardPreview.updateExpiry('');
        window.VisaCardPreview.updateCvv('');
        window.VisaCardPreview.flipToFront();
      }
      goToStep(1);
    });
  }

  /* ==========================================================================
     Transactions Ledger Table & Pagination
     ========================================================================== */

  async function loadTransactions() {
    if (!txTableBody) return;
    txTableBody.innerHTML = `<tr><td colspan="9" class="text-center loading-cell">Fetching real-time transaction ledger...</td></tr>`;

    const res = await window.VisaPaymentAPI.fetchTransactions({
      page: state.txPagination.page,
      limit: state.txPagination.limit,
      status: state.txPagination.status,
      search: state.txPagination.search
    });

    if (!res.ok || !res.data.success) {
      txTableBody.innerHTML = `<tr><td colspan="9" class="text-center loading-cell text-danger">Failed to load transactions.</td></tr>`;
      return;
    }

    const { transactions, pagination } = res.data.data;

    if (!transactions || transactions.length === 0) {
      txTableBody.innerHTML = `<tr><td colspan="9" class="text-center loading-cell">No transactions found matching criteria.</td></tr>`;
      if (paginationInfo) paginationInfo.textContent = '0 transactions found';
      if (btnPrevPage) btnPrevPage.disabled = true;
      if (btnNextPage) btnNextPage.disabled = true;
      return;
    }

    let rowsHtml = '';
    transactions.forEach(tx => {
      let badgeClass = 'badge-success';
      if (tx.status === 'DECLINED') badgeClass = 'badge-danger';
      else if (tx.status === 'FLAGGED_REVIEW') badgeClass = 'badge-warning';

      const dateStr = new Date(tx.timestamp).toLocaleString([], {
        month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit'
      });

      rowsHtml += `
        <tr>
          <td><strong class="font-mono">${tx.transactionId}</strong></td>
          <td><span class="font-mono">${tx.authCode}</span></td>
          <td>${tx.cardholderName}</td>
          <td>${tx.brand} •••• ${tx.last4}</td>
          <td><strong>${tx.currency} ${Number(tx.amount).toFixed(2)}</strong></td>
          <td><span class="badge-status ${badgeClass}">${tx.status}</span></td>
          <td>${tx.riskLevel}</td>
          <td><time datetime="${tx.timestamp}">${dateStr}</time></td>
          <td class="text-right">
            <button type="button" class="btn btn-secondary btn-small btn-view-receipt" data-tx-id="${tx.transactionId}">
              View
            </button>
          </td>
        </tr>
      `;
    });

    txTableBody.innerHTML = rowsHtml;

    // Attach click handlers to View Receipt buttons
    const viewButtons = txTableBody.querySelectorAll('.btn-view-receipt');
    viewButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const txId = btn.getAttribute('data-tx-id');
        const found = transactions.find(t => t.transactionId === txId);
        if (found) openReceiptModal(found);
      });
    });

    // Update pagination controls
    if (paginationInfo) {
      paginationInfo.textContent = `Showing ${(pagination.page - 1) * pagination.limit + 1}–${Math.min(pagination.page * pagination.limit, pagination.totalRecords)} of ${pagination.totalRecords} transactions`;
    }
    if (paginationCurrentPage) {
      paginationCurrentPage.textContent = `Page ${pagination.page} of ${pagination.totalPages}`;
    }
    if (btnPrevPage) btnPrevPage.disabled = !pagination.hasPrev;
    if (btnNextPage) btnNextPage.disabled = !pagination.hasNext;
  }

  // Filter & Search Event Listeners
  if (txSearchInput) {
    let debounceTimer;
    txSearchInput.addEventListener('input', (e) => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        state.txPagination.search = e.target.value;
        state.txPagination.page = 1;
        loadTransactions();
      }, 300);
    });
  }

  if (txStatusFilter) {
    txStatusFilter.addEventListener('change', (e) => {
      state.txPagination.status = e.target.value;
      state.txPagination.page = 1;
      loadTransactions();
    });
  }

  if (btnRefreshTxs) {
    btnRefreshTxs.addEventListener('click', () => loadTransactions());
  }

  if (btnPrevPage) {
    btnPrevPage.addEventListener('click', () => {
      if (state.txPagination.page > 1) {
        state.txPagination.page--;
        loadTransactions();
      }
    });
  }

  if (btnNextPage) {
    btnNextPage.addEventListener('click', () => {
      state.txPagination.page++;
      loadTransactions();
    });
  }

  /* ==========================================================================
     Receipt Modal Dialog
     ========================================================================== */

  function openReceiptModal(tx) {
    if (!receiptModal || !modalReceiptContent) return;

    modalReceiptContent.innerHTML = `
      <div class="digital-receipt-card" style="border:none; box-shadow:none; padding:0;">
        <div class="receipt-header">
          <div class="receipt-brand">
            <span class="visa-badge">VISA</span>
            <span class="receipt-label">Network Verification Receipt</span>
          </div>
          <div class="receipt-ref-group">
            <span class="receipt-number">${tx.receipt ? tx.receipt.receiptNumber : 'REC-AUDIT'}</span>
            <span class="receipt-date">${new Date(tx.timestamp).toLocaleString()}</span>
          </div>
        </div>

        <div class="receipt-grid">
          <div class="receipt-col">
            <span class="receipt-col-label">Transaction ID</span>
            <strong class="receipt-val font-mono">${tx.transactionId}</strong>
          </div>
          <div class="receipt-col">
            <span class="receipt-col-label">Auth Code</span>
            <strong class="receipt-val font-mono">${tx.authCode}</strong>
          </div>
          <div class="receipt-col">
            <span class="receipt-col-label">Card</span>
            <strong class="receipt-val">${tx.brand} •••• ${tx.last4}</strong>
          </div>
          <div class="receipt-col">
            <span class="receipt-col-label">Risk Level</span>
            <strong class="receipt-val">${tx.riskLevel} (${tx.fraudRiskScore})</strong>
          </div>
        </div>

        <table class="receipt-table">
          <thead>
            <tr>
              <th scope="col">Description</th>
              <th scope="col" class="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Checkout Charge (${tx.cardholderName})</td>
              <td class="text-right">${tx.currency} ${Number(tx.amount).toFixed(2)}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr class="receipt-total-row">
              <th scope="row" class="text-right">Authorized Total:</th>
              <td class="text-right">${tx.currency} ${Number(tx.amount).toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>

        <div class="receipt-footer-notes">
          <p>Network RRN: <span class="font-mono">${tx.networkRrn}</span> | Settlement: <strong>${tx.settlementStatus || 'SETTLED'}</strong></p>
        </div>
      </div>
    `;

    if (window.VisaA11y) {
      window.VisaA11y.trapFocus(receiptModal, () => {
        // Closed callback
      });
      window.VisaA11y.announcePolite(`Receipt dialog opened for transaction ${tx.transactionId}`);
    }
  }

  function closeModal() {
    if (window.VisaA11y) {
      window.VisaA11y.releaseFocus(receiptModal);
    } else if (receiptModal) {
      receiptModal.setAttribute('hidden', '');
    }
  }

  if (btnCloseModal) btnCloseModal.addEventListener('click', closeModal);
  if (btnModalDone) btnModalDone.addEventListener('click', closeModal);
  if (btnModalPrint) {
    btnModalPrint.addEventListener('click', () => {
      window.print();
    });
  }

  // Initial load
  updateCurrencyUI();
  loadTransactions();
});
