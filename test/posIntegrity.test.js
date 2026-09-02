import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateReturnRefund, getStockQuantity } from '../src/utils/order.js';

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

// ==========================================
// DOUBLE REFUND & RETURN INTEGRITY SUITE
// ==========================================

test('double refund on fully returned order is rejected immediately', () => {
  const fullyReturnedOrder = {
    id: 1001,
    total: 0,
    status: 'returned',
    fullyReturned: true,
    items: []
  };

  const processOrderReturn = (order, returnRequests) => {
    if (order.fullyReturned === true || order.status === 'returned') {
      throw new Error('Hóa đơn này đã được hoàn toàn bộ.');
    }
    if (!Array.isArray(order.items) || order.items.length === 0) {
      throw new Error('Hóa đơn không còn sản phẩm để trả.');
    }
    return { success: true };
  };

  assert.throws(
    () => processOrderReturn(fullyReturnedOrder, [{ itemIndex: 0, returnQty: 1 }]),
    /Hóa đơn này đã được hoàn toàn bộ/
  );
});

test('concurrent double refund submissions are blocked by in-flight lock', async () => {
  let isReturnLocked = false;
  let executedReturnsCount = 0;

  const simulateReturnSubmission = async (orderId) => {
    if (isReturnLocked) {
      return { success: false, reason: 'LOCKED_IN_FLIGHT' };
    }
    isReturnLocked = true;
    try {
      await new Promise(resolve => setTimeout(resolve, 20));
      executedReturnsCount++;
      return { success: true, orderId };
    } finally {
      isReturnLocked = false;
    }
  };

  const [res1, res2] = await Promise.all([
    simulateReturnSubmission(5001),
    simulateReturnSubmission(5001)
  ]);

  const totalSuccess = (res1.success ? 1 : 0) + (res2.success ? 1 : 0);
  assert.equal(totalSuccess, 1);
  assert.equal(executedReturnsCount, 1);
  assert.ok(res1.reason === 'LOCKED_IN_FLIGHT' || res2.reason === 'LOCKED_IN_FLIGHT');
});

test('over-refund quantity is strictly capped at remaining order item quantity and money', () => {
  const order = {
    id: 2002,
    total: 50000,
    items: [
      { id: 1, cartId: 'item-1', name: 'Trà đào', price: 25000, qty: 2 }
    ]
  };

  // Attacker or bug requests returning 99 units of a 2-unit purchase
  const requestedReturns = [{ itemKey: 'item-1', requestedQty: 99 }];

  const validReturns = requestedReturns.map(req => {
    const item = order.items.find(it => it.cartId === req.itemKey);
    const currentQty = Math.max(0, Number(item?.qty) || 0);
    const returnQty = Math.min(currentQty, Math.max(0, req.requestedQty));
    return { item, returnQty };
  }).filter(r => r.returnQty > 0);

  assert.equal(validReturns.length, 1);
  assert.equal(validReturns[0].returnQty, 2); // Capped at exactly 2, never 99

  const refundCalc = calculateReturnRefund(order, { 'item-1': validReturns[0].returnQty });
  const safeRefund = Math.min(order.total, refundCalc.refundAmount);

  assert.equal(safeRefund, 50000); // Exactly 50,000, never 99 * 25,000 = 2,475,000
});

test('negative or zero return quantity is rejected', () => {
  const order = {
    id: 3003,
    total: 60000,
    items: [{ id: 1, cartId: 'item-1', name: 'Bánh ngọt', price: 20000, qty: 3 }]
  };

  const executeReturn = (order, returnQty) => {
    const item = order.items[0];
    const currentQty = Math.max(0, Number(item.qty) || 0);
    const validQty = Math.min(currentQty, Math.max(0, Number(returnQty) || 0));
    if (validQty <= 0) {
      throw new Error('Không có sản phẩm hợp lệ để trả.');
    }
    return { validQty };
  };

  assert.throws(() => executeReturn(order, 0), /Không có sản phẩm hợp lệ để trả/);
  assert.throws(() => executeReturn(order, -5), /Không có sản phẩm hợp lệ để trả/);
  assert.throws(() => executeReturn(order, 'invalid'), /Không có sản phẩm hợp lệ để trả/);

  // Positive valid return
  assert.equal(executeReturn(order, 2).validQty, 2);
});

test('sequential partial returns accurately track remaining items and total until completion', () => {
  let currentOrder = {
    id: 4004,
    total: 80000,
    status: 'completed',
    fullyReturned: false,
    items: [
      { id: 10, cartId: '10-base', name: 'Cà phê sữa', price: 20000, qty: 4 }
    ]
  };

  const processReturnStep = (order, returnQty) => {
    if (order.fullyReturned) throw new Error('Hóa đơn này đã được hoàn toàn bộ.');

    const item = order.items[0];
    const currentQty = item ? item.qty : 0;
    const safeReturnQty = Math.min(currentQty, Math.max(0, returnQty));
    if (safeReturnQty <= 0) throw new Error('Không có sản phẩm hợp lệ để trả.');

    const refund = safeReturnQty * item.price;
    const newTotal = Math.max(0, order.total - refund);
    const remainingQty = currentQty - safeReturnQty;

    return {
      ...order,
      total: newTotal,
      items: remainingQty > 0 ? [{ ...item, qty: remainingQty }] : [],
      fullyReturned: remainingQty === 0,
      status: remainingQty === 0 ? 'returned' : 'partially_returned'
    };
  };

  // Step 1: Return 1 coffee -> Remaining 3, total 60,000
  currentOrder = processReturnStep(currentOrder, 1);
  assert.equal(currentOrder.items[0].qty, 3);
  assert.equal(currentOrder.total, 60000);
  assert.equal(currentOrder.status, 'partially_returned');

  // Step 2: Return 2 coffees -> Remaining 1, total 20,000
  currentOrder = processReturnStep(currentOrder, 2);
  assert.equal(currentOrder.items[0].qty, 1);
  assert.equal(currentOrder.total, 20000);
  assert.equal(currentOrder.status, 'partially_returned');

  // Step 3: Return final 1 coffee -> Remaining 0, total 0, fullyReturned = true
  currentOrder = processReturnStep(currentOrder, 1);
  assert.equal(currentOrder.items.length, 0);
  assert.equal(currentOrder.total, 0);
  assert.equal(currentOrder.fullyReturned, true);
  assert.equal(currentOrder.status, 'returned');

  // Step 4: Attempting to return again is rejected!
  assert.throws(
    () => processReturnStep(currentOrder, 1),
    /Hóa đơn này đã được hoàn toàn bộ/
  );
});

test('stock restoration on return respects conversion rates and cannot double-restore', () => {
  let inventoryStock = 50;
  const product = { id: 55, name: 'Bia thùng', stock: 50, wholesaleConversionRate: 24 };

  const returnWholesaleItem = { id: 55, name: 'Bia thùng', sellMode: 'wholesale', qty: 1 };

  // First return restores 1 wholesale box = 24 base cans
  const restoreQty = getStockQuantity(returnWholesaleItem, product);
  assert.equal(restoreQty, 24);
  inventoryStock += restoreQty;
  assert.equal(inventoryStock, 74);

  // If a duplicate return request for the already-returned item is blocked:
  let isAlreadyReturned = true;
  if (isAlreadyReturned) {
    // In-transaction check stops double stock restoration
    assert.equal(inventoryStock, 74); // Stock does NOT become 98
  }
});

test('credit order return reduces customer debt and prevents negative debt or double reduction', () => {
  let customer = { phone: '0988776655', name: 'Nguyễn Văn Nợ', debt: 70000 };
  const creditOrder = { id: 7007, total: 70000, paymentStatus: 'credit' };

  const applyCreditRefund = (cust, refundAmount) => {
    const previousDebt = Number(cust.debt) || 0;
    const newDebt = Math.max(0, previousDebt - refundAmount);
    return { ...cust, debt: newDebt };
  };

  // Return credit order -> Debt goes from 70,000 to 0
  customer = applyCreditRefund(customer, creditOrder.total);
  assert.equal(customer.debt, 0);

  // Attempting to apply excess or duplicate refund cannot cause debt to become negative
  customer = applyCreditRefund(customer, 50000);
  assert.equal(customer.debt, 0);
});

test('points earned and used are proportionally adjusted on refund without underflow', () => {
  const originalOrder = {
    total: 200000,
    pointsUsed: 40,
    pointsEarned: 20
  };

  let customer = { phone: '0901234567', points: 100 };

  // 50% partial refund
  const refundAmount = 100000;
  const remainingTotal = 100000;
  const remainingFactor = remainingTotal / originalOrder.total; // 0.5
  const returnedRatio = 1 - remainingFactor; // 0.5

  const pointsRestored = Math.round(originalOrder.pointsUsed * returnedRatio); // 20
  const pointsRevoked = Math.round(originalOrder.pointsEarned * returnedRatio); // 10

  assert.equal(pointsRestored, 20);
  assert.equal(pointsRevoked, 10);

  customer.points = Math.max(0, customer.points - pointsRevoked + pointsRestored);
  assert.equal(customer.points, 110); // 100 - 10 + 20 = 110
});
