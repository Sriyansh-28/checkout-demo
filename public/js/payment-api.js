/**
 * VisaPay Flow - REST API Client Module
 * Communicates with backend endpoints for tokenization, authorization, and ledger transactions.
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.VisaPaymentAPI = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const BASE_URL = '/api/v1';

  async function request(endpoint, options = {}) {
    const url = `${BASE_URL}${endpoint}`;
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };

    try {
      const response = await fetch(url, {
        ...options,
        headers
      });

      const data = await response.json().catch(() => ({}));

      return {
        ok: response.ok,
        status: response.status,
        headers: response.headers,
        data
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: { error: 'Network communication failure. Please verify server connectivity.' }
      };
    }
  }

  /**
   * Tokenize credit/debit card data.
   * @param {object} cardData 
   * @returns {Promise<object>}
   */
  async function tokenizeCard(cardData) {
    return request('/tokenize', {
      method: 'POST',
      body: JSON.stringify(cardData)
    });
  }

  /**
   * Authorize a payment with a tokenized card.
   * @param {object} authData 
   * @returns {Promise<object>}
   */
  async function authorizePayment(authData) {
    return request('/authorize', {
      method: 'POST',
      body: JSON.stringify(authData),
      headers: authData.idempotencyKey ? { 'Idempotency-Key': authData.idempotencyKey } : {}
    });
  }

  /**
   * Query transaction logs with pagination and filters.
   * @param {object} [params] 
   * @returns {Promise<object>}
   */
  async function fetchTransactions(params = {}) {
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page);
    if (params.limit) query.set('limit', params.limit);
    if (params.status) query.set('status', params.status);
    if (params.search) query.set('search', params.search);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    return request(`/transactions${queryString}`, {
      method: 'GET'
    });
  }

  return {
    tokenizeCard,
    authorizePayment,
    fetchTransactions
  };
}));
