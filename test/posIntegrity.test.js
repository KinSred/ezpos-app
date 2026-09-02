import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { db } from '../src/db.js';
import { executeOrderRefund } from '../src/services/refundService.js';
import { processCheckoutTransaction } from '../src/services/checkoutService.js';

/**
 * Double-checkout UI concurrency simulation
 */
test('double checkout lock prevents concurrent duplicate order submissions at UI layer', async () => {
  let isLocked = false;
  let executionCount = 0;

  const simulateCheckoutSubmission = async () => {
    if (isLocked) {
      return { success: false, reason: 'LOCKED_IN_FLIGHT' };
    }
    isLocked = true;
    try {
      await new Promise(resolve => setTimeout(resolve, 20));
      executionCount++;
      return { success: true };
    } finally {
      isLocked = false;
    }
  };

  const [res1, res2] = await Promise.all([
    simulateCheckoutSubmission(),
    simulateCheckoutSubmission()
  ]);

  const successCount = (res1.success ? 1 : 0) + (res2.success ? 1 : 0);
  assert.equal(successCount, 1);
  assert.equal(executionCount, 1);
  assert.ok(res1.reason === 'LOCKED_IN_FLIGHT' || res2.reason === 'LOCKED_IN_FLIGHT');
});

/**
 * Production Checkout: Insufficient stock aborts order transaction
 */
test('production processCheckoutTransaction rejects transaction and leaves stock intact when stock is insufficient', async () => {
  await db.open();
  await db.products.clear();
  await db.products.add({ id: 501, name: 'Bia Heineken', stock: 5 });

  const admin = { id: 1, role: 'admin' };
  const order = {
    total: 200000,
    items: [{ id: 501, name: 'Bia Heineken', qty: 10, price: 20000 }]
  };

  await assert.rejects(
    async () => processCheckoutTransaction({
      db,
      newOrder: order,
      checkoutItems: [{ item: { id: 501, name: 'Bia Heineken' }, quantity: 10 }],
      isHideStock: false,
      currentUser: admin,
      finalAmount: 200000
    }),
    /Tồn kho "Bia Heineken" không đủ: cần 10, hiện có 5/
  );

  // Invariant verification: Stock remained untouched at 5 (not negative, not deducted)
  const product = await db.products.get(501);
  assert.equal(product.stock, 5);
});

/**
 * Production Checkout: Customer points validation and deduction
 */
test('production processCheckoutTransaction rejects if customer points used exceeds available points', async () => {
  await db.open();
  await db.customers.clear();
  await db.customers.add({ phone: '0909999888', name: 'Khách VIP', points: 50 });

  const admin = { id: 1, role: 'admin' };
  const customer = { phone: '0909999888', name: 'Khách VIP', points: 50 };
  const order = { total: 100000, items: [] };

  await assert.rejects(
    async () => processCheckoutTransaction({
      db,
      newOrder: order,
      checkoutItems: [],
      isHideStock: true,
      currentUser: admin,
      customer,
      requestedPointsUsed: 100, // Exceeds 50
      finalAmount: 100000
    }),
    /Số điểm khả dụng đã thay đổi/
  );

  // Customer points remain 50
  const custAfter = await db.customers.get('0909999888');
  assert.equal(custAfter.points, 50);
});

/**
 * Production Checkout: Credit sale invariant: customer required and debt properly accrued
 */
test('production processCheckoutTransaction requires customer and increases debt accurately for credit sale', async () => {
  await db.open();
  await db.customers.clear();
  await db.customers.add({ phone: '0912345678', name: 'Trần B', debt: 100000 });
  await db.customerTransactions.clear();

  const admin = { id: 1, role: 'admin' };

  // 1. Missing customer throws
  await assert.rejects(
    async () => processCheckoutTransaction({
      db,
      newOrder: { total: 250000, items: [] },
      checkoutItems: [],
      isHideStock: true,
      currentUser: admin,
      customer: null,
      isCredit: true,
      finalAmount: 250000
    }),
    /Vui lòng chọn khách hàng trước khi ghi nợ/
  );

  // 2. Valid credit sale updates debt to 350,000 and records customer transaction
  const customer = { phone: '0912345678', name: 'Trần B' };
  const completedOrder = await processCheckoutTransaction({
    db,
    newOrder: { total: 250000, items: [{ name: 'Sữa', qty: 5 }] },
    checkoutItems: [],
    isHideStock: true,
    currentUser: admin,
    customer,
    isCredit: true,
    finalAmount: 250000
  });

  assert.equal(completedOrder.customerPreviousDebt, 100000);
  assert.equal(completedOrder.customerRemainingDebt, 350000);

  const updatedCust = await db.customers.get('0912345678');
  assert.equal(updatedCust.debt, 350000);

  const txs = await db.customerTransactions.where('customerPhone').equals('0912345678').toArray();
  assert.equal(txs.length, 1);
  assert.equal(txs[0].amount, 250000);
  assert.equal(txs[0].remainingDebt, 350000);
});

/**
 * Production Checkout: Shift authorization guard for cashiers
 */
test('production processCheckoutTransaction requires active shift for non-admin cashiers', async () => {
  await db.open();
  await db.shifts.clear();
  await db.shifts.add({ id: 10, userId: 2, status: 'closed' });

  const cashier = { id: 2, role: 'cashier' };
  const order = { total: 50000, items: [] };

  // Closed shift throws
  await assert.rejects(
    async () => processCheckoutTransaction({
      db,
      newOrder: order,
      checkoutItems: [],
      isHideStock: true,
      currentUser: cashier,
      currentShift: { id: 10 },
      finalAmount: 50000
    }),
    /Ca làm việc đã kết thúc/
  );

  // Missing shift throws
  await assert.rejects(
    async () => processCheckoutTransaction({
      db,
      newOrder: order,
      checkoutItems: [],
      isHideStock: true,
      currentUser: cashier,
      currentShift: null,
      finalAmount: 50000
    }),
    /Chưa có ca làm việc đang mở/
  );
});

/**
 * Production Checkout: Concurrent double checkout prevents negative stock
 */
test('production processCheckoutTransaction prevents negative stock when concurrent checkouts race for last inventory', async () => {
  await db.open();
  await db.products.clear();
  await db.products.add({ id: 808, name: 'Tai nghe Bluetooth', stock: 5 });

  const admin = { id: 1, role: 'admin' };
  const createOrderPayload = () => ({
    total: 500000,
    items: [{ id: 808, name: 'Tai nghe Bluetooth', qty: 5, price: 100000 }]
  });

  // Two concurrent checkouts attempt to buy all 5 units at the exact same moment
  const results = await Promise.allSettled([
    processCheckoutTransaction({
      db,
      newOrder: createOrderPayload(),
      checkoutItems: [{ item: { id: 808, name: 'Tai nghe Bluetooth' }, quantity: 5 }],
      isHideStock: false,
      currentUser: admin,
      finalAmount: 500000
    }),
    processCheckoutTransaction({
      db,
      newOrder: createOrderPayload(),
      checkoutItems: [{ item: { id: 808, name: 'Tai nghe Bluetooth' }, quantity: 5 }],
      isHideStock: false,
      currentUser: admin,
      finalAmount: 500000
    })
  ]);

  const fulfilled = results.filter(r => r.status === 'fulfilled');
  const rejected = results.filter(r => r.status === 'rejected');

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].reason.message, /Tồn kho "Tai nghe Bluetooth" không đủ/);

  // Stock is exactly 0, never -5
  const prod = await db.products.get(808);
  assert.equal(prod.stock, 0);
});

// ==========================================
// DOUBLE REFUND & RETURN PRODUCTION SUITE
// ==========================================

test('production executeOrderRefund rejects double refund on fully returned order', async () => {
  await db.open();
  await db.orders.clear();
  await db.orders.add({
    id: 1001,
    total: 0,
    status: 'returned',
    fullyReturned: true,
    items: []
  });

  await assert.rejects(
    async () => executeOrderRefund({
      db,
      orderId: 1001,
      returnedItems: [{ itemIndex: 0, returnQty: 1 }]
    }),
    /Hóa đơn này đã được hoàn toàn bộ/
  );
});

test('production executeOrderRefund rejects when orderId does not exist', async () => {
  await db.open();
  await db.orders.clear();

  await assert.rejects(
    async () => executeOrderRefund({
      db,
      orderId: 999999,
      returnedItems: []
    }),
    /Hóa đơn không còn tồn tại/
  );
});

test('production executeOrderRefund strictly caps over-refund quantity and money', async () => {
  await db.open();
  await db.orders.clear();
  await db.products.clear();

  await db.products.add({ id: 10, name: 'Trà đào', stock: 10 });
  await db.orders.add({
    id: 2002,
    total: 50000,
    status: 'completed',
    fullyReturned: false,
    items: [
      { id: 10, name: 'Trà đào', price: 25000, qty: 2 }
    ]
  });

  // Client requests returning 99 units of a 2-unit order
  const updatedOrder = await executeOrderRefund({
    db,
    orderId: 2002,
    returnedItems: [
      { itemIndex: 0, returnQty: 99 }
    ]
  });

  // Returned amount is capped to exactly 50,000, not 99 * 25,000 = 2,475,000
  assert.equal(updatedOrder.returnedAmount, 50000);
  assert.equal(updatedOrder.total, 0);
  assert.equal(updatedOrder.fullyReturned, true);
  assert.equal(updatedOrder.status, 'returned');

  // Stock increased by exactly 2 (from 10 to 12), not 99
  const prod = await db.products.get(10);
  assert.equal(prod.stock, 12);
});

test('production executeOrderRefund rejects zero or negative return requests', async () => {
  await db.open();
  await db.orders.clear();
  await db.orders.add({
    id: 3003,
    total: 60000,
    items: [{ id: 1, name: 'Bánh ngọt', price: 20000, qty: 3 }]
  });

  await assert.rejects(
    async () => executeOrderRefund({
      db,
      orderId: 3003,
      returnedItems: [{ itemIndex: 0, returnQty: 0 }]
    }),
    /Không có sản phẩm hợp lệ để trả/
  );

  await assert.rejects(
    async () => executeOrderRefund({
      db,
      orderId: 3003,
      returnedItems: [{ itemIndex: 0, returnQty: -5 }]
    }),
    /Không có sản phẩm hợp lệ để trả/
  );
});

test('production executeOrderRefund tracks sequential partial returns accurately until completion and blocks subsequent returns', async () => {
  await db.open();
  await db.orders.clear();
  await db.products.clear();

  await db.products.add({ id: 20, name: 'Cà phê sữa', stock: 10 });
  await db.orders.add({
    id: 4004,
    total: 80000,
    status: 'completed',
    fullyReturned: false,
    items: [
      { id: 20, name: 'Cà phê sữa', price: 20000, qty: 4 }
    ]
  });

  // Step 1: Return 1 coffee -> Remaining 3, total 60,000
  const orderAfterStep1 = await executeOrderRefund({
    db,
    orderId: 4004,
    returnedItems: [{ itemIndex: 0, returnQty: 1 }]
  });
  assert.equal(orderAfterStep1.total, 60000);
  assert.equal(orderAfterStep1.returnedAmount, 20000);
  assert.equal(orderAfterStep1.items[0].qty, 3);
  assert.equal(orderAfterStep1.fullyReturned, false);

  // Step 2: Return 2 coffees -> Remaining 1, total 20,000
  const orderAfterStep2 = await executeOrderRefund({
    db,
    orderId: 4004,
    returnedItems: [{ itemIndex: 0, returnQty: 2 }]
  });
  assert.equal(orderAfterStep2.total, 20000);
  assert.equal(orderAfterStep2.returnedAmount, 60000);
  assert.equal(orderAfterStep2.items[0].qty, 1);
  assert.equal(orderAfterStep2.fullyReturned, false);

  // Step 3: Return final 1 coffee -> Remaining 0, total 0, fullyReturned = true
  const orderAfterStep3 = await executeOrderRefund({
    db,
    orderId: 4004,
    returnedItems: [{ itemIndex: 0, returnQty: 1 }]
  });
  assert.equal(orderAfterStep3.total, 0);
  assert.equal(orderAfterStep3.returnedAmount, 80000);
  assert.equal(orderAfterStep3.items.length, 0);
  assert.equal(orderAfterStep3.fullyReturned, true);
  assert.equal(orderAfterStep3.status, 'returned');

  // Step 4: Attempting to return again is rejected
  await assert.rejects(
    async () => executeOrderRefund({
      db,
      orderId: 4004,
      returnedItems: [{ itemIndex: 0, returnQty: 1 }]
    }),
    /Hóa đơn này đã được hoàn toàn bộ/
  );

  // Stock restored exactly 4 (from 10 to 14)
  const product = await db.products.get(20);
  assert.equal(product.stock, 14);
});

test('production executeOrderRefund respects unit conversion rates and cannot double-restore stock', async () => {
  await db.open();
  await db.orders.clear();
  await db.products.clear();

  // 1 wholesale box = 24 base units
  await db.products.add({ id: 55, name: 'Bia thùng', stock: 50, wholesaleConversionRate: 24 });
  await db.orders.add({
    id: 5005,
    total: 300000,
    status: 'completed',
    fullyReturned: false,
    items: [
      { id: 55, name: 'Bia thùng', sellMode: 'wholesale', price: 300000, qty: 1 }
    ]
  });

  // First return restores 1 box = 24 cans
  await executeOrderRefund({
    db,
    orderId: 5005,
    returnedItems: [{ itemIndex: 0, returnQty: 1 }]
  });

  const prodAfter = await db.products.get(55);
  assert.equal(prodAfter.stock, 74); // 50 + 24 = 74

  // Second duplicate return attempt throws and does NOT double-restore stock
  await assert.rejects(
    async () => executeOrderRefund({
      db,
      orderId: 5005,
      returnedItems: [{ itemIndex: 0, returnQty: 1 }]
    }),
    /Hóa đơn này đã được hoàn toàn bộ/
  );

  const prodFinal = await db.products.get(55);
  assert.equal(prodFinal.stock, 74); // Remained 74, did NOT become 98
});

test('production executeOrderRefund reduces customer debt and records transaction for credit orders', async () => {
  await db.open();
  await db.orders.clear();
  await db.customers.clear();
  await db.customerTransactions.clear();

  await db.customers.add({ phone: '0988776655', name: 'Nguyễn Văn Nợ', debt: 70000 });
  await db.orders.add({
    id: 7007,
    total: 70000,
    paymentStatus: 'credit',
    customerPhone: '0988776655',
    status: 'completed',
    fullyReturned: false,
    items: [{ id: 99, name: 'Gạo ST25', price: 70000, qty: 1 }]
  });

  // Return credit order -> Debt reduced from 70,000 to 0
  await executeOrderRefund({
    db,
    orderId: 7007,
    returnedItems: [{ itemIndex: 0, returnQty: 1 }]
  });

  const custAfter = await db.customers.get('0988776655');
  assert.equal(custAfter.debt, 0);

  const txs = await db.customerTransactions.where('customerPhone').equals('0988776655').toArray();
  assert.equal(txs.length, 1);
  assert.equal(txs[0].type, 'payment');
  assert.equal(txs[0].amount, 70000);
  assert.equal(txs[0].remainingDebt, 0);
});

test('production executeOrderRefund adjusts customer points proportionally without underflow', async () => {
  await db.open();
  await db.orders.clear();
  await db.customers.clear();

  await db.customers.add({ phone: '0901234567', name: 'VIP Customer', points: 100 });
  await db.orders.add({
    id: 8008,
    total: 200000,
    pointsUsed: 40,
    pointsEarned: 20,
    customerPhone: '0901234567',
    status: 'completed',
    fullyReturned: false,
    items: [
      { id: 1, name: 'Món A', price: 100000, qty: 1 },
      { id: 2, name: 'Món B', price: 100000, qty: 1 }
    ]
  });

  // Return 50% of the order (Món A: 100,000 / 200,000 = 50%)
  await executeOrderRefund({
    db,
    orderId: 8008,
    returnedItems: [{ itemIndex: 0, returnQty: 1 }]
  });

  // 50% returned -> restores 20 used points, revokes 10 earned points
  // Final points = 100 - 10 + 20 = 110
  const custAfter = await db.customers.get('0901234567');
  assert.equal(custAfter.points, 110);
});

test('production executeOrderRefund anti-tampering: rejects when itemKey does not match order item key', async () => {
  await db.open();
  await db.orders.clear();
  await db.orders.add({
    id: 8888,
    total: 50000,
    status: 'completed',
    items: [{ id: 15, name: 'Sữa', price: 50000, qty: 1 }]
  });

  await assert.rejects(
    async () => executeOrderRefund({
      db,
      orderId: 8888,
      returnedItems: [{ itemIndex: 0, itemKey: 'TAMPERED_KEY', returnQty: 1 }]
    }),
    /Hóa đơn đã thay đổi/
  );
});

test('production executeOrderRefund concurrency: simultaneous refunds cannot exceed total refundable amount', async () => {
  await db.open();
  await db.orders.clear();
  await db.products.clear();

  await db.products.add({ id: 77, name: 'Nước ép cam', stock: 10 });
  await db.orders.add({
    id: 9009,
    total: 100000,
    status: 'completed',
    fullyReturned: false,
    items: [
      { id: 77, name: 'Nước ép cam', price: 50000, qty: 2 }
    ]
  });

  // Two simultaneous full return requests for the entire 2 items
  const results = await Promise.allSettled([
    executeOrderRefund({
      db,
      orderId: 9009,
      returnedItems: [{ itemIndex: 0, returnQty: 2 }]
    }),
    executeOrderRefund({
      db,
      orderId: 9009,
      returnedItems: [{ itemIndex: 0, returnQty: 2 }]
    })
  ]);

  const fulfilled = results.filter(r => r.status === 'fulfilled');
  const rejected = results.filter(r => r.status === 'rejected');

  // Invariant: Exactly one succeeds and one rejects
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.match(rejected[0].reason.message, /Hóa đơn này đã được hoàn toàn bộ/);

  const finalOrder = await db.orders.get(9009);
  assert.equal(finalOrder.returnedAmount, 100000);
  assert.equal(finalOrder.total, 0);
  assert.equal(finalOrder.fullyReturned, true);

  // Stock restored exactly 2, never 4
  const prod = await db.products.get(77);
  assert.equal(prod.stock, 12);
});
