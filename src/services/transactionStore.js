/**
 * VisaPay Flow - Transaction Store & Query Service
 * Maintains an in-memory ledger with rich pre-seeded transaction logs, pagination, search, and metrics.
 */

class TransactionStore {
  constructor() {
    /** @type {Array<object>} */
    this.transactions = [];
    this.seedInitialTransactions();
  }

  /**
   * Pre-seed historical transactions for realistic dashboard and table experience.
   */
  seedInitialTransactions() {
    const seedData = [
      {
        transactionId: 'txn_9a8b1c2d3e4f5001',
        authCode: 'AUTH-829104',
        token: 'tok_visa_7f8a9b0c1d2e3f4a',
        brand: 'Visa',
        last4: '4242',
        maskedPan: '•••• •••• •••• 4242',
        cardholderName: 'Eleanor Vance',
        amountCents: 14999,
        currency: 'USD',
        status: 'AUTHORIZED',
        riskLevel: 'LOW',
        fraudRiskScore: 0.04,
        latencyMs: 142,
        idempotencyKey: 'idemp_seed_001',
        customerEmail: 'eleanor.vance@hillhouse.org',
        items: [{ id: 'prod_101', name: 'Cloud SaaS Annual Plan', quantity: 1, unitPriceCents: 14999 }],
        timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
        networkRrn: '982736192837',
        settlementStatus: 'SETTLED'
      },
      {
        transactionId: 'txn_9a8b1c2d3e4f5002',
        authCode: 'AUTH-193847',
        token: 'tok_visa_1b2c3d4e5f6a7b8c',
        brand: 'Visa',
        last4: '1881',
        maskedPan: '•••• •••• •••• 1881',
        cardholderName: 'Marcus Sterling',
        amountCents: 8950,
        currency: 'EUR',
        status: 'AUTHORIZED',
        riskLevel: 'LOW',
        fraudRiskScore: 0.08,
        latencyMs: 168,
        idempotencyKey: 'idemp_seed_002',
        customerEmail: 'marcus.sterling@apex.de',
        items: [{ id: 'prod_102', name: 'Developer Tooling License', quantity: 1, unitPriceCents: 8950 }],
        timestamp: new Date(Date.now() - 3600000 * 5).toISOString(),
        networkRrn: '817263541290',
        settlementStatus: 'SETTLED'
      },
      {
        transactionId: 'txn_9a8b1c2d3e4f5003',
        authCode: 'AUTH-458921',
        token: 'tok_visa_9d8e7f6a5b4c3d2e',
        brand: 'Visa',
        last4: '0005',
        maskedPan: '•••• •••• •••• 0005',
        cardholderName: 'Aarav Patel',
        amountCents: 349900,
        currency: 'INR',
        status: 'AUTHORIZED',
        riskLevel: 'LOW',
        fraudRiskScore: 0.12,
        latencyMs: 135,
        idempotencyKey: 'idemp_seed_003',
        customerEmail: 'aarav.patel@techcorp.in',
        items: [{ id: 'prod_103', name: 'Ergonomic Standing Desk Kit', quantity: 1, unitPriceCents: 349900 }],
        timestamp: new Date(Date.now() - 3600000 * 8).toISOString(),
        networkRrn: '761298341562',
        settlementStatus: 'PENDING'
      },
      {
        transactionId: 'txn_9a8b1c2d3e4f5004',
        authCode: 'AUTH-DECLINED',
        token: 'tok_visa_4a5b6c7d8e9f0a1b',
        brand: 'Visa',
        last4: '0002',
        maskedPan: '•••• •••• •••• 0002',
        cardholderName: 'Samantha Reid',
        amountCents: 250000,
        currency: 'GBP',
        status: 'DECLINED',
        declineReason: 'INSUFFICIENT_FUNDS_OR_EXCEEDED_LIMIT',
        riskLevel: 'MEDIUM',
        fraudRiskScore: 0.45,
        latencyMs: 210,
        idempotencyKey: 'idemp_seed_004',
        customerEmail: 's.reid@designstudios.co.uk',
        items: [{ id: 'prod_104', name: 'Workstation Display 4K Ultra', quantity: 2, unitPriceCents: 125000 }],
        timestamp: new Date(Date.now() - 3600000 * 12).toISOString(),
        networkRrn: '654312987654',
        settlementStatus: 'FAILED'
      },
      {
        transactionId: 'txn_9a8b1c2d3e4f5005',
        authCode: 'AUTH-FLAGGED',
        token: 'tok_visa_3c4d5e6f7a8b9c0d',
        brand: 'Visa',
        last4: '9998',
        maskedPan: '•••• •••• •••• 9998',
        cardholderName: 'Viktor Dragos',
        amountCents: 1250000,
        currency: 'USD',
        status: 'FLAGGED_REVIEW',
        declineReason: 'HIGH_VELOCITY_ANOMALY_TRIGGERED',
        riskLevel: 'HIGH',
        fraudRiskScore: 0.88,
        latencyMs: 245,
        idempotencyKey: 'idemp_seed_005',
        customerEmail: 'v.dragos@easternholdings.com',
        items: [{ id: 'prod_105', name: 'Enterprise Cluster Server Node', quantity: 1, unitPriceCents: 1250000 }],
        timestamp: new Date(Date.now() - 3600000 * 18).toISOString(),
        networkRrn: '543216789012',
        settlementStatus: 'UNDER_REVIEW'
      },
      {
        transactionId: 'txn_9a8b1c2d3e4f5006',
        authCode: 'AUTH-773190',
        token: 'tok_visa_2a3b4c5d6e7f8a9b',
        brand: 'Visa',
        last4: '4111',
        maskedPan: '•••• •••• •••• 4111',
        cardholderName: 'Chloe Bennett',
        amountCents: 4500,
        currency: 'USD',
        status: 'AUTHORIZED',
        riskLevel: 'LOW',
        fraudRiskScore: 0.02,
        latencyMs: 118,
        idempotencyKey: 'idemp_seed_006',
        customerEmail: 'chloe.bennett@creative.net',
        items: [{ id: 'prod_106', name: 'Digital Typography Bundle', quantity: 1, unitPriceCents: 4500 }],
        timestamp: new Date(Date.now() - 3600000 * 24).toISOString(),
        networkRrn: '432109876543',
        settlementStatus: 'SETTLED'
      }
    ];

    this.transactions.push(...seedData);
  }

  /**
   * Save a new transaction record.
   * @param {object} tx 
   * @returns {object}
   */
  add(tx) {
    this.transactions.unshift(tx);
    return tx;
  }

  /**
   * Find transaction by ID.
   * @param {string} transactionId 
   * @returns {object|null}
   */
  findById(transactionId) {
    return this.transactions.find(t => t.transactionId === transactionId) || null;
  }

  /**
   * Find transaction by Idempotency Key.
   * @param {string} idempotencyKey 
   * @returns {object|null}
   */
  findByIdempotencyKey(idempotencyKey) {
    if (!idempotencyKey) return null;
    return this.transactions.find(t => t.idempotencyKey === idempotencyKey) || null;
  }

  /**
   * Query transactions with pagination, status filter, and keyword search.
   * @param {object} params
   * @param {number} [params.page=1]
   * @param {number} [params.limit=10]
   * @param {string} [params.status='ALL']
   * @param {string} [params.search='']
   * @returns {object}
   */
  query({ page = 1, limit = 10, status = 'ALL', search = '' }) {
    let filtered = [...this.transactions];

    // Status filter
    if (status && status !== 'ALL') {
      filtered = filtered.filter(t => t.status === status);
    }

    // Keyword search across transactionId, authCode, cardholderName, customerEmail, last4
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(t =>
        (t.transactionId && t.transactionId.toLowerCase().includes(q)) ||
        (t.authCode && t.authCode.toLowerCase().includes(q)) ||
        (t.cardholderName && t.cardholderName.toLowerCase().includes(q)) ||
        (t.customerEmail && t.customerEmail.toLowerCase().includes(q)) ||
        (t.last4 && t.last4.includes(q)) ||
        (t.currency && t.currency.toLowerCase().includes(q))
      );
    }

    const totalRecords = filtered.length;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const totalPages = Math.ceil(totalRecords / limitNum) || 1;
    const offset = (pageNum - 1) * limitNum;

    const paginated = filtered.slice(offset, offset + limitNum);

    // Compute summary analytics
    const approvedCount = this.transactions.filter(t => t.status === 'AUTHORIZED').length;
    const approvalRate = this.transactions.length > 0
      ? ((approvedCount / this.transactions.length) * 100).toFixed(1)
      : '100.0';

    return {
      transactions: paginated,
      pagination: {
        page: pageNum,
        limit: limitNum,
        totalRecords,
        totalPages,
        hasNext: pageNum < totalPages,
        hasPrev: pageNum > 1
      },
      metrics: {
        totalTransactions: this.transactions.length,
        approvalRate: `${approvalRate}%`,
        activeCurrencyCount: new Set(this.transactions.map(t => t.currency)).size
      }
    };
  }
}

module.exports = new TransactionStore();
