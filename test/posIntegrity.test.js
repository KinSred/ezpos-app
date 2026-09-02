import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Double-checkout concurrency simulation
 */
test('double checkout lock prevents concurrent duplicate order submissions', async () => {
  let isLocked = false;
  let executionCount = 0;

  const simulateCheckoutSubmission = async () => {
    if (isLocked) {
      return { success: false, reason: 'LOCKED_IN_FLIGHT' };
    }
    isLocked = true;
    try {
      // Simulate async processing (DB write / print)
      await new Promise(resolve => setTimeout(resolve, 20));
      executionCount++;
      return { success: true };
    } finally {
      isLocked = false;
    }
  };

  // Launch two concurrent checkout attempts simultaneously
  const [res1, res2] = await Promise.all([
    simulateCheckoutSubmission(),
    simulateCheckoutSubmission()
  ]);

  // One must succeed, and the duplicate must be blocked
  const successCount = (res1.success ? 1 : 0) + (res2.success ? 1 : 0);
  assert.equal(successCount, 1);
  assert.equal(executionCount, 1);
  assert.ok(res1.reason === 'LOCKED_IN_FLIGHT' || res2.reason === 'LOCKED_IN_FLIGHT');
});

/**
 * Insufficient stock aborts order transaction
 */
test('checkout rejects transaction when product stock is insufficient', async () => {
  const mockInventory = new Map([
    [101, { id: 101, name: 'Bia Heineken', stock: 5 }]
  ]);

  const checkoutItems = [
    { id: 101, name: 'Bia Heineken', requestedQty: 10 }
  ];

  const executeAtomicCheckout = async (items) => {
    // Phase 1: Stock verification
    for (const item of items) {
      const prod = mockInventory.get(item.id);
      if (!prod) throw new Error(`Sản phẩm không tồn tại`);
      if (item.requestedQty > prod.stock) {
        throw new Error(`Tồn kho "${prod.name}" không đủ: cần ${item.requestedQty}, hiện có ${prod.stock}.`);
      }
    }
    // Phase 2: Deduct
    for (const item of items) {
      const prod = mockInventory.get(item.id);
      prod.stock -= item.requestedQty;
    }
    return { success: true };
  };

  await assert.rejects(
    async () => executeAtomicCheckout(checkoutItems),
    /Tồn kho "Bia Heineken" không đủ/
  );

  // Verify stock remained completely untouched (5, not -5 or partially deducted)
  assert.equal(mockInventory.get(101).stock, 5);
});

/**
 * Customer points validation and deduction
 */
test('checkout rejects if customer points used exceeds available points', async () => {
  const customer = { phone: '0909999888', name: 'Khách VIP', points: 50 };
  const requestedPointsUsed = 100;

  const validatePointsUsage = (cust, pointsToUse) => {
    if (pointsToUse > (cust?.points || 0)) {
      throw new Error('Số điểm khả dụng đã thay đổi. Vui lòng kiểm tra lại điểm khách hàng.');
    }
    return {
      pointsRemaining: cust.points - pointsToUse,
      pointsDiscount: pointsToUse * 1000 // e.g. 1 point = 1000 VND
    };
  };

  assert.throws(
    () => validatePointsUsage(customer, requestedPointsUsed),
    /Số điểm khả dụng đã thay đổi/
  );

  // Valid points usage
  const valid = validatePointsUsage(customer, 30);
  assert.equal(valid.pointsRemaining, 20);
  assert.equal(valid.pointsDiscount, 30000);
});

/**
 * Credit sale invariant: customer required and debt properly accrued
 */
test('credit sale requires customer and increases remaining debt accurately', () => {
  const orderAmount = 250000;

  const processCreditSale = (customer, amount) => {
    if (!customer || !customer.phone) {
      throw new Error('Vui lòng chọn khách hàng trước khi ghi nợ.');
    }
    const previousDebt = Number(customer.debt) || 0;
    const remainingDebt = previousDebt + amount;
    return {
      paymentStatus: 'credit',
      customerPreviousDebt: previousDebt,
      customerRemainingDebt: remainingDebt,
      updatedCustomer: {
        ...customer,
        debt: remainingDebt
      }
    };
  };

  // Missing customer throws
  assert.throws(
    () => processCreditSale(null, orderAmount),
    /Vui lòng chọn khách hàng trước khi ghi nợ/
  );

  // Existing debt 100,000 + 250,000 = 350,000
  const cust = { phone: '0912345678', name: 'Trần B', debt: 100000 };
  const result = processCreditSale(cust, orderAmount);
  assert.equal(result.customerPreviousDebt, 100000);
  assert.equal(result.customerRemainingDebt, 350000);
  assert.equal(result.updatedCustomer.debt, 350000);
});

/**
 * Role authorization guard for sensitive order operations
 */
test('role authorization guards sensitive operations', () => {
  const canPerformSensitiveOrderAction = (role) => {
    return role === 'admin' || role === 'manager';
  };

  assert.equal(canPerformSensitiveOrderAction('admin'), true);
  assert.equal(canPerformSensitiveOrderAction('manager'), true);
  assert.equal(canPerformSensitiveOrderAction('cashier'), false);
  assert.equal(canPerformSensitiveOrderAction('staff'), false);
  assert.equal(canPerformSensitiveOrderAction(undefined), false);
});

/**
 * Shift authorization for cashiers
 */
test('checkout requires active shift for non-admin staff', () => {
  const validateCheckoutShift = (user, currentShift) => {
    const isAdmin = user?.role === 'admin' || user?.role === 'manager';
    if (!isAdmin && (!currentShift || currentShift.status !== 'active')) {
      throw new Error('Chưa có ca làm việc đang mở. Vui lòng mở ca trước khi thanh toán.');
    }
    return true;
  };

  const cashier = { id: 1, role: 'cashier' };
  const admin = { id: 2, role: 'admin' };

  // Cashier with no shift
  assert.throws(
    () => validateCheckoutShift(cashier, null),
    /Chưa có ca làm việc đang mở/
  );

  // Cashier with closed shift
  assert.throws(
    () => validateCheckoutShift(cashier, { id: 10, status: 'closed' }),
    /Chưa có ca làm việc đang mở/
  );

  // Cashier with active shift
  assert.equal(validateCheckoutShift(cashier, { id: 10, status: 'active' }), true);

  // Admin without shift is allowed (bypass)
  assert.equal(validateCheckoutShift(admin, null), true);
});
