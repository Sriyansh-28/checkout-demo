/**
 * Checkout Demo - The page: four checkout steps, the transaction table and the receipt dialog
 */

document.addEventListener('DOMContentLoaded', () => {
  // Initialize Controllers
  if (window.CardPreview) window.CardPreview.init();
  if (window.PageSettings) window.PageSettings.init();

  const state = {
    currentStep: 1,
    cartUsdCents: 14999, // $149.99
    currentCurrency: 'USD',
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
      brand: '',
      last4: ''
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

  function getCartTotal() {
    const amountCents = window.Money.convertUsdCents(state.cartUsdCents, state.currentCurrency);
    const formatted = window.Money.formatCents(amountCents, state.currentCurrency);
    return { amountCents, formatted, formattedWithCode: `${formatted} ${state.currentCurrency}` };
  }

  function updateCurrencyUI() {
    const converted = getCartTotal();
    if (cartItemPrice) cartItemPrice.textContent = converted.formatted;
    if (summarySubtotal) summarySubtotal.textContent = converted.formatted;
    if (summaryTotal) summaryTotal.textContent = converted.formattedWithCode;

    const revChargeTotal = document.getElementById('rev-charge-total');
    if (revChargeTotal) revChargeTotal.textContent = converted.formattedWithCode;

    // The demo has no fee and no tax, but show the zero in the right currency.
    const zero = window.Money.formatCents(0, state.currentCurrency);
    ['summary-fee', 'summary-tax'].forEach(id => { document.getElementById(id).textContent = zero; });
  }

  if (currencySelect) {
    currencySelect.addEventListener('change', (e) => {
      state.currentCurrency = e.target.value;
      updateCurrencyUI();
      if (window.PageSettings) {
        window.PageSettings.announcePolite(`Currency switched to ${state.currentCurrency}. Total updated to ${getCartTotal().formattedWithCode}.`);
      }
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

    if (window.PageSettings) {
      window.PageSettings.announcePolite(`${stepNames[targetStep]} active.`);
    }

    // Shift keyboard focus to step container heading
    const heading = document.getElementById(`step-${targetStep}-heading`);
    if (heading) {
      heading.setAttribute('tabindex', '-1');
      heading.focus();
    }
  }

  /** Mark a field as wrong (with a message) or right, on screen and for screen readers. */
  function setFieldState(input, error) {
    input.classList.toggle('is-invalid', Boolean(error));
    input.classList.toggle('is-valid', !error);
    input.setAttribute('aria-invalid', String(Boolean(error)));
    document.getElementById(`${input.id}-error`).textContent = error || '';
  }

  /** Remove the marks while a field is empty or half typed. */
  function clearFieldState(input) {
    input.classList.remove('is-invalid', 'is-valid');
    input.removeAttribute('aria-invalid');
    document.getElementById(`${input.id}-error`).textContent = '';
  }

  /* ==========================================================================
     Step 1 Validation & Submission
     ========================================================================== */

  function validateStep1() {
    let isValid = true;

    const fields = [
      { id: 'customer-name', name: 'Full Name', check: v => v.trim().length >= 2, err: 'Please enter a name.' },
      { id: 'customer-email', name: 'Email Address', check: v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()), err: 'Please enter an email address, such as jane@example.com.' },
      { id: 'street-address', name: 'Street Address', check: v => v.trim().length >= 5, err: 'Please enter a valid street address.' },
      { id: 'city-input', name: 'City', check: v => v.trim().length >= 2, err: 'Please enter your city.' },
      { id: 'state-input', name: 'State', check: v => v.trim().length >= 2, err: 'Please enter your state or province.' },
      { id: 'postal-code', name: 'Postal Code', check: v => /^[a-zA-Z0-9\s-]{3,10}$/.test(v.trim()), err: 'Please enter a valid postal/zip code.' }
    ];

    fields.forEach(field => {
      const isRight = field.check(document.getElementById(field.id).value);
      if (!isRight) isValid = false;
      setFieldState(document.getElementById(field.id), isRight ? '' : field.err);
    });

    if (!isValid && window.PageSettings) {
      window.PageSettings.announceAssertive('Form contains errors. Please check the marked fields.');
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
        if (window.CardPreview) window.CardPreview.updateName(state.customer.name);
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
      if (window.CardPreview) window.CardPreview.updateName(val);
      clearFieldState(inputCardName);
    });
  }

  // 2. Card Number Real-Time Luhn Algorithm Check
  if (inputCardNum) {
    inputCardNum.addEventListener('input', (e) => {
      const raw = e.target.value;
      const clean = window.CardRules.sanitizeCardNumber(raw);
      const formatted = window.CardRules.formatCardNumber(clean);
      e.target.value = formatted;

      // Update 3D card preview
      if (window.CardPreview) window.CardPreview.updateNumber(formatted);

      // Detect Brand
      const brandInfo = window.CardRules.detectCardBrand(clean);
      if (cardBrandText) cardBrandText.textContent = brandInfo.brand;
      if (cardBrandBadge) {
        cardBrandBadge.className = `brand-badge brand-${brandInfo.code}`;
      }

      // Luhn Check if 13-19 digits
      if (clean.length >= 13) {
        const isLuhnValid = window.CardRules.validateLuhn(clean);
        setFieldState(inputCardNum, isLuhnValid ? '' : 'Card number checksum is invalid.');
        if (isLuhnValid) {
          if (luhnIndicator) luhnIndicator.textContent = '✓';
          if (cardLuhnStatus) {
            cardLuhnStatus.textContent = 'Luhn Check: Valid';
            cardLuhnStatus.className = 'luhn-badge valid';
          }
        } else {
          if (luhnIndicator) luhnIndicator.textContent = '✗';
          if (cardLuhnStatus) {
            cardLuhnStatus.textContent = 'Luhn Check: Invalid Checksum';
            cardLuhnStatus.className = 'luhn-badge invalid';
          }
        }
      } else {
        clearFieldState(inputCardNum);
        if (luhnIndicator) luhnIndicator.textContent = '';
        if (cardLuhnStatus) {
          cardLuhnStatus.textContent = clean.length > 0 ? `Digits: ${clean.length}/16` : '';
          cardLuhnStatus.className = 'luhn-badge';
        }
      }
    });

    inputCardNum.addEventListener('blur', () => {
      const clean = window.CardRules.sanitizeCardNumber(inputCardNum.value);
      if (clean.length > 0 && !window.CardRules.validateLuhn(clean)) {
        if (window.PageSettings) {
          window.PageSettings.announceAssertive('Alert: Card number failed Luhn checksum validation.');
        }
      }
    });
  }

  // 3. Expiration Date Formatting & Sync
  if (inputCardExp) {
    inputCardExp.addEventListener('input', (e) => {
      const formatted = window.CardRules.formatExpiry(e.target.value);
      e.target.value = formatted;
      if (window.CardPreview) window.CardPreview.updateExpiry(formatted);

      if (formatted.length === 5) {
        setFieldState(inputCardExp, window.CardRules.validateExpiry(formatted) ? '' : 'Card has expired or month is invalid.');
      } else {
        clearFieldState(inputCardExp);
      }
    });
  }

  /** American Express uses 4 digits, everything else 3. The server applies the same rule. */
  function cvvLength() {
    return window.CardRules.detectCardBrand(inputCardNum.value).cvvLength;
  }

  // 4. CVV Masking & Preview Sync
  if (inputCardCvv) {
    inputCardCvv.addEventListener('input', (e) => {
      const clean = e.target.value.replace(/\D/g, '');
      e.target.value = clean;
      if (window.CardPreview) window.CardPreview.updateCvv(clean);

      if (clean.length === cvvLength()) {
        setFieldState(inputCardCvv, '');
      } else {
        clearFieldState(inputCardCvv);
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

      if (window.PageSettings) {
        window.PageSettings.announcePolite(`Test card details loaded for ${name}.`);
      }
    });
  });

  // Step 2 Form Submission
  function validateStep2() {
    const checks = [
      [inputCardName, inputCardName.value.trim().length >= 2, 'Please enter the cardholder name.'],
      [inputCardNum, window.CardRules.validateLuhn(inputCardNum.value), 'Please enter a valid card number.'],
      [inputCardExp, window.CardRules.validateExpiry(inputCardExp.value), 'Please enter a valid expiration date (MM/YY).'],
      [inputCardCvv, inputCardCvv.value.length === cvvLength(), `Please enter the ${cvvLength()}-digit security code.`]
    ];
    checks.forEach(([input, isRight, message]) => setFieldState(input, isRight ? '' : message));
    const isValid = checks.every(([, isRight]) => isRight);

    if (!isValid && window.PageSettings) {
      window.PageSettings.announceAssertive('Please fix the highlighted card payment errors.');
    }

    return isValid;
  }

  if (formStep2) {
    formStep2.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!validateStep2()) return;

      const cleanPan = window.CardRules.sanitizeCardNumber(inputCardNum.value);
      state.payment = {
        cardholderName: inputCardName.value.trim(),
        cardNumber: cleanPan,
        expiry: inputCardExp.value.trim(),
        cvv: inputCardCvv.value.trim(),
        brand: window.CardRules.detectCardBrand(cleanPan).brand,
        last4: cleanPan.slice(-4),
        token: null,
        // One key for this checkout, so clicking Authorize again can't pay twice.
        idempotencyKey: `idemp_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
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
      if (revChargeTotal) revChargeTotal.textContent = getCartTotal().formattedWithCode;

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

  /** The server has swapped the card for a token, so drop the number and CVV from the page. */
  function forgetCard() {
    state.payment.cardNumber = '';
    state.payment.cvv = '';
    [inputCardNum, inputCardCvv].forEach(input => {
      input.value = '';
      input.dispatchEvent(new Event('input'));
    });
    if (window.CardPreview) window.CardPreview.updateNumber(`•••• •••• •••• ${state.payment.last4}`);
  }

  if (btnSubmitAuth) {
    btnSubmitAuth.addEventListener('click', async () => {
      // Set button loading state
      btnSubmitAuth.disabled = true;
      if (authBtnSpinner) authBtnSpinner.classList.remove('sr-only');
      if (authBtnLabel) authBtnLabel.textContent = 'Authorizing...';

      if (window.PageSettings) {
        window.PageSettings.announcePolite('Running the demo payment.');
      }

      try {
        // Step A: Swap the card for a token. A retry after a lost reply already has one.
        if (!state.payment.token) {
          const tokenRes = await window.PaymentApi.tokenizeCard({
            cardNumber: state.payment.cardNumber,
            cardholderName: state.payment.cardholderName,
            expiry: state.payment.expiry,
            cvv: state.payment.cvv
          });

          if (!tokenRes.ok || !tokenRes.data.success) {
            throw new Error(tokenRes.data.error || 'Card tokenization failed.');
          }

          state.payment.token = tokenRes.data.token;
          forgetCard();
        }

        // Step B: Authorize the payment with this checkout's idempotency key
        const { amountCents } = getCartTotal();
        const authRes = await window.PaymentApi.authorizePayment({
          token: state.payment.token,
          amountCents,
          currency: state.currentCurrency,
          idempotencyKey: state.payment.idempotencyKey,
          customerEmail: state.customer.email,
          billingAddress: {
            street: state.customer.street,
            city: state.customer.city,
            state: state.customer.state,
            postalCode: state.customer.postalCode,
            country: state.customer.country
          },
          items: [
            { id: 'sample_plan', name: 'Sample annual plan', quantity: 1, unitPriceCents: amountCents }
          ]
        });

        if (!authRes.ok || !authRes.data.success) {
          const errMsg = authRes.data.declineReason || authRes.data.error || 'Payment authorization was declined.';
          alert(`Demo payment not authorized: ${errMsg}`);
          if (window.PageSettings) {
            window.PageSettings.announceAssertive(`Demo payment not authorized: ${errMsg}`);
          }
          btnSubmitAuth.disabled = false;
          if (authBtnSpinner) authBtnSpinner.classList.add('sr-only');
          if (authBtnLabel) authBtnLabel.textContent = 'Authorize Demo Payment';
          return;
        }

        // Step C: Render Instant Digital Receipt on Step 4
        const receipt = authRes.data.receipt;
        populateDigitalReceipt(receipt);

        goToStep(4);
        if (window.PageSettings) {
          window.PageSettings.announcePolite('Demo payment authorized. The receipt is shown.');
        }

        // Refresh transaction table to show latest entry
        loadTransactions();

      } catch (err) {
        alert(`Payment error: ${err.message}`);
        if (window.PageSettings) {
          window.PageSettings.announceAssertive(`Payment Error: ${err.message}`);
        }
      } finally {
        btnSubmitAuth.disabled = false;
        if (authBtnSpinner) authBtnSpinner.classList.add('sr-only');
        if (authBtnLabel) authBtnLabel.textContent = 'Authorize Demo Payment';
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
    document.getElementById('rec-fee').textContent = window.Money.formatCents(receipt.financials.processingFeeCents, receipt.financials.currency);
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
      if (window.CardPreview) {
        window.CardPreview.updateNumber('');
        window.CardPreview.updateName('');
        window.CardPreview.updateExpiry('');
        window.CardPreview.updateCvv('');
        window.CardPreview.flipToFront();
      }
      goToStep(1);
    });
  }

  /* ==========================================================================
     Transactions Ledger Table & Pagination
     ========================================================================== */

  async function loadTransactions() {
    if (!txTableBody) return;
    txTableBody.innerHTML = `<tr><td colspan="9" class="text-center loading-cell">Loading transactions...</td></tr>`;

    const res = await window.PaymentApi.fetchTransactions({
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
          <td><strong class="font-mono">${tx.transactionId}</strong>${tx.isSample ? ' (sample)' : ''}</td>
          <td><span class="font-mono">${tx.authCode}</span></td>
          <td>${tx.cardholderName}</td>
          <td>${tx.brand} •••• ${tx.last4}</td>
          <td><strong>${window.Money.formatCents(tx.amountCents, tx.currency)} ${tx.currency}</strong></td>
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
    const total = `${window.Money.formatCents(tx.amountCents, tx.currency)} ${tx.currency}`;

    modalReceiptContent.innerHTML = `
      <div class="digital-receipt-card" style="border:none; box-shadow:none; padding:0;">
        <div class="receipt-header">
          <div class="receipt-brand">
            <span class="demo-badge">DEMO</span>
            <span class="receipt-label">Demo receipt, not proof of payment</span>
          </div>
          <div class="receipt-ref-group">
            <span class="receipt-number">${tx.receiptNumber || 'Sample row, no receipt'}</span>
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
              <td>Demo checkout (${tx.cardholderName})</td>
              <td class="text-right">${total}</td>
            </tr>
          </tbody>
          <tfoot>
            <tr class="receipt-total-row">
              <th scope="row" class="text-right">Total:</th>
              <td class="text-right">${total}</td>
            </tr>
          </tfoot>
        </table>

        <div class="receipt-footer-notes">
          <p>Reference (random): <span class="font-mono">${tx.networkRrn}</span> | Settlement (simulated): <strong>${tx.settlementStatus}</strong></p>
        </div>
      </div>
    `;

    if (window.PageSettings) {
      window.PageSettings.trapFocus(receiptModal, () => {
        // Closed callback
      });
      window.PageSettings.announcePolite(`Receipt dialog opened for transaction ${tx.transactionId}`);
    }
  }

  function closeModal() {
    if (window.PageSettings) {
      window.PageSettings.releaseFocus(receiptModal);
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
