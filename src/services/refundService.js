import { calculateReturnRefund, getOrderItemKey, getStockQuantity } from '../utils/order.js';

/**
 * Production Refund Service
 * Handles atomic order returns, stock restoration, customer debt adjustments,
 * points revocation/restoration, and double-refund prevention within an atomic Dexie transaction.
 *
 * Enforces:
 * 1. Fresh database order re-read inside the transaction (no stale client objects).
 * 2. Strict rejection of already fully-returned orders (status === 'returned' || fullyReturned === true).
 * 3. Strict clamping of return quantities to remaining order items.
 * 4. Safe refund calculation capped strictly to the order's current total.
 * 5. Atomic stock restoration with conversion rate multiplication.
 * 6. Customer debt reduction for credit orders without underflow.
 * 7. Proportional points revocation and restoration.
 */
export const executeOrderRefund = async ({
  db,
  orderId,
  returnedItems = [],
  currentUser = null
}) => {
  if (!db) throw new Error('Database instance is required.');
  if (orderId === undefined || orderId === null) throw new Error('Mã đơn hàng không hợp lệ.');

  let updatedOrder = null;

  await db.transaction(
    'rw',
    [db.orders, db.products, db.customers, db.customerTransactions],
    async () => {
      // Invariant 1: Always re-read the fresh order state from the database
      const currentOrder = await db.orders.get(orderId);
      if (!currentOrder) {
        throw new Error('Hóa đơn không còn tồn tại.');
      }

      // Invariant 2: Double refund guard on completed returns
      if (currentOrder.fullyReturned === true || currentOrder.status === 'returned') {
        throw new Error('Hóa đơn này đã được hoàn toàn bộ.');
      }

      const requestedByIndex = new Map();
      for (const ret of Array.isArray(returnedItems) ? returnedItems : []) {
        const itemIndex = Number(ret?.itemIndex);
        if (!Number.isInteger(itemIndex) || itemIndex < 0) continue;
        const requestedQty = Math.max(0, Number(ret?.returnQty) || 0);
        const itemKey = typeof ret?.itemKey === 'string' && ret.itemKey.trim() !== '' ? ret.itemKey.trim() : null;
        const productId = ret?.productId !== undefined && ret?.productId !== null && String(ret.productId).trim() !== '' ? ret.productId : null;
        const previousRequest = requestedByIndex.get(itemIndex);
        if (previousRequest
          && ((itemKey && previousRequest.itemKey && previousRequest.itemKey !== itemKey)
            || (productId && previousRequest.productId && String(previousRequest.productId) !== String(productId)))) {
          throw new Error('Yêu cầu trả hàng chứa dữ liệu sản phẩm không nhất quán.');
        }
        requestedByIndex.set(itemIndex, {
          itemKey: itemKey || previousRequest?.itemKey,
          productId: productId || previousRequest?.productId,
          requestedQty: (previousRequest?.requestedQty || 0) + requestedQty
        });
      }

      const validReturns = [...requestedByIndex.entries()]
        .map(([itemIndex, request]) => {
          const item = currentOrder.items?.[itemIndex];
          const currentItemKey = item ? getOrderItemKey(item, itemIndex) : '';
          if (!item
            || (request.itemKey && currentItemKey !== request.itemKey)
            || (request.productId !== undefined && request.productId !== '' && String(item.id) !== String(request.productId))) {
            throw new Error('Hóa đơn đã thay đổi. Vui lòng đóng và mở lại màn hình trả hàng.');
          }
          const currentQty = Math.max(0, Number(item?.qty ?? item?.quantity) || 0);
          const returnQty = Math.min(currentQty, request.requestedQty);
          return item && returnQty > 0
            ? { itemIndex, item, returnQty }
            : null;
        })
        .filter(Boolean);

      if (validReturns.length === 0) {
        throw new Error('Không có sản phẩm hợp lệ để trả.');
      }

      // Restore product inventory based on sellMode and conversion rates
      if (currentOrder.stockTracked !== false) {
        for (const ret of validReturns) {
          const product = await db.products.get(ret.item.id);
          if (!product) continue;
          const restoreQty = getStockQuantity({ ...ret.item, qty: ret.returnQty }, product);
          await db.products.update(product.id, {
            stock: (Number(product.stock) || 0) + restoreQty
          });
        }
      }

      const updatedItems = currentOrder.items
        .map((item, itemIndex) => {
          const ret = validReturns.find(candidate => candidate.itemIndex === itemIndex);
          if (!ret) return item;
          return { ...item, qty: Math.max(0, (Number(item.qty ?? item.quantity) || 0) - ret.returnQty) };
        })
        .filter(item => (Number(item.qty ?? item.quantity) || 0) > 0);

      const refundQuantities = Object.fromEntries(
        validReturns.map(ret => [getOrderItemKey(ret.item, ret.itemIndex), ret.returnQty])
      );
      const currentTotal = Math.max(0, Number(currentOrder.total) || 0);

      // Recompute strictly from the fresh database record
      const calculatedRefund = calculateReturnRefund(currentOrder, refundQuantities).refundAmount;
      const safeRefund = Math.min(currentTotal, Math.max(0, calculatedRefund));
      const newTotal = Math.max(0, currentTotal - safeRefund);
      const remainingFactor = currentTotal > 0 ? newTotal / currentTotal : 0;
      const returnedAt = Date.now();
      const isCreditOrder = currentOrder.paymentStatus === 'credit' || currentOrder.paymentMethod === 'credit';

      let pointsRestored = 0;
      let pointsRevoked = 0;
      let customerRemainingDebt = currentOrder.customerRemainingDebt;
      if (currentOrder.customerPhone) {
        const currentCustomer = await db.customers.get(currentOrder.customerPhone);
        if (currentCustomer) {
          const returnedRatio = 1 - remainingFactor;
          pointsRestored = Math.round((Number(currentOrder.pointsUsed) || 0) * returnedRatio);
          pointsRevoked = Math.round((Number(currentOrder.pointsEarned) || 0) * returnedRatio);
          const customerUpdate = {
            points: Math.max(0, (Number(currentCustomer.points) || 0) - pointsRevoked + pointsRestored)
          };

          if (isCreditOrder) {
            const previousDebt = Number(currentCustomer.debt) || 0;
            customerRemainingDebt = Math.max(0, previousDebt - safeRefund);
            customerUpdate.debt = customerRemainingDebt;
            await db.customerTransactions.add({
              customerPhone: currentOrder.customerPhone,
              timestamp: returnedAt,
              type: 'payment',
              amount: safeRefund,
              orderId: currentOrder.id,
              note: `Trả hàng HĐ #${currentOrder.id} (Giảm nợ)`,
              previousDebt,
              remainingDebt: customerRemainingDebt
            });
          }

          await db.customers.update(currentOrder.customerPhone, customerUpdate);
        }
      }

      const scaleMoney = field => Math.round((Number(currentOrder[field]) || 0) * remainingFactor);
      const paymentPatch = {};
      if (currentOrder.paymentMethod === 'cash') {
        paymentPatch.cashReceived = newTotal;
        paymentPatch.changeAmount = 0;
      } else if (currentOrder.paymentMethod === 'split') {
        const remainingCash = Math.round((Number(currentOrder.cashReceived) || 0) * remainingFactor);
        paymentPatch.cashReceived = Math.min(newTotal, remainingCash);
        paymentPatch.transferAmount = Math.max(0, newTotal - paymentPatch.cashReceived);
        paymentPatch.changeAmount = 0;
      } else if (currentOrder.paymentMethod === 'vietqr' || currentOrder.paymentMethod === 'transfer') {
        paymentPatch.transferAmount = newTotal;
      }

      await db.orders.update(currentOrder.id, {
        ...paymentPatch,
        items: updatedItems,
        total: newTotal,
        baseTotal: scaleMoney('baseTotal'),
        promoDiscount: scaleMoney('promoDiscount'),
        discount: scaleMoney('discount'),
        totalDiscount: scaleMoney('totalDiscount'),
        pointsDiscount: scaleMoney('pointsDiscount'),
        totalTax: scaleMoney('totalTax'),
        surcharge: scaleMoney('surcharge'),
        pointsUsed: Math.max(0, (Number(currentOrder.pointsUsed) || 0) - pointsRestored),
        pointsEarned: Math.max(0, (Number(currentOrder.pointsEarned) || 0) - pointsRevoked),
        customerRemainingDebt,
        returnedAmount: (Number(currentOrder.returnedAmount) || 0) + safeRefund,
        returnHistory: [
          ...(Array.isArray(currentOrder.returnHistory) ? currentOrder.returnHistory : []),
          {
            timestamp: returnedAt,
            amount: safeRefund,
            returnedByUserId: currentUser?.id,
            items: validReturns.map(ret => ({
              productId: ret.item.id,
              name: ret.item.name,
              qty: ret.returnQty,
              unit: ret.item.unit
            }))
          }
        ],
        hasReturns: true,
        fullyReturned: updatedItems.length === 0,
        status: updatedItems.length === 0 ? 'returned' : 'partially_returned'
      });

      updatedOrder = await db.orders.get(currentOrder.id);
    }
  );

  return updatedOrder;
};
