/**
 * Production Checkout Transaction Service
 * Executes atomic checkout against Dexie IndexedDB.
 * Enforces in-transaction stock verification, customer points verification,
 * shift validity, and debt integrity.
 */
export const processCheckoutTransaction = async ({
  db,
  newOrder,
  checkoutItems = [],
  isHideStock = false,
  currentUser = null,
  currentShift = null,
  customer = null,
  requestedPointsUsed = 0,
  earnedPoints = 0,
  pointsEnabled = false,
  isCredit = false,
  finalAmount = 0,
  orderTimestamp = Date.now()
}) => {
  if (!db) throw new Error('Database instance is required.');
  if (!newOrder) throw new Error('Order payload is required.');

  await db.transaction(
    'rw',
    [db.orders, db.products, db.customers, db.customerTransactions, db.shifts],
    async () => {
      const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'manager';

      if (!isAdmin && !currentShift?.id) {
        throw new Error('Chưa có ca làm việc đang mở. Vui lòng mở ca trước khi thanh toán.');
      }

      let liveShift = null;
      if (currentShift?.id) {
        liveShift = await db.shifts.get(currentShift.id);
        if (!isAdmin && (!liveShift || liveShift.status !== 'active')) {
          throw new Error('Ca làm việc đã kết thúc. Vui lòng mở ca mới trước khi thanh toán.');
        }
      }

      if (liveShift) {
        newOrder.shiftId = liveShift.id;
      }

      // Generate the order number inside the write transaction
      if (!newOrder.id) {
        let generatedId;
        for (let attempts = 0; attempts < 10; attempts++) {
          const candidate = Math.floor(100000 + Math.random() * 900000);
          if (!(await db.orders.get(candidate))) {
            generatedId = candidate;
            break;
          }
        }
        newOrder.id = generatedId || Date.now();
      }

      let currentCustomer = null;
      if (customer) {
        currentCustomer = await db.customers.get(customer.phone);
        if (!currentCustomer) {
          throw new Error('Khách hàng đã bị xóa hoặc thay đổi. Vui lòng chọn lại khách hàng.');
        }
        if (requestedPointsUsed > (Number(currentCustomer.points) || 0)) {
          throw new Error('Số điểm khả dụng đã thay đổi. Vui lòng kiểm tra lại điểm khách hàng.');
        }

        newOrder.customerName = currentCustomer.name;
        if (isCredit) {
          newOrder.customerPreviousDebt = Number(currentCustomer.debt) || 0;
          newOrder.customerRemainingDebt = newOrder.customerPreviousDebt + finalAmount;
        }
      } else if (isCredit) {
        throw new Error('Vui lòng chọn khách hàng trước khi ghi nợ.');
      }

      await db.orders.add(newOrder);

      if (!isHideStock) {
        for (const { item, quantity } of checkoutItems) {
          const prod = await db.products.get(item.id);
          if (!prod) throw new Error(`Sản phẩm "${item.name}" không còn tồn tại trong kho.`);

          const mode = item.sellMode || (item.isWholesale ? 'wholesale' : 'base');
          let conversion = 1;
          if (mode === 'wholesale') conversion = Number(prod.wholesaleConversionRate) || 1;
          if (mode === 'mid') conversion = Number(prod.midConversionRate) || 1;

          const deductQty = quantity * conversion;
          const currentStock = Number(prod.stock) || 0;
          if (deductQty > currentStock) {
            throw new Error(`Tồn kho "${prod.name}" không đủ: cần ${deductQty}, hiện có ${currentStock}.`);
          }
          await db.products.update(item.id, { stock: currentStock - deductQty });
        }
      }

      if (currentCustomer) {
        const newPoints = pointsEnabled
          ? Math.max(0, (Number(currentCustomer.points) || 0) - requestedPointsUsed) + earnedPoints
          : (Number(currentCustomer.points) || 0);
        const updateData = { points: newPoints };

        if (isCredit) {
          updateData.debt = newOrder.customerRemainingDebt;
          const itemsSummary = (newOrder.items || []).map(it => `${it.name} x${it.qty}`).join(', ');
          await db.customerTransactions.add({
            customerPhone: currentCustomer.phone,
            timestamp: orderTimestamp,
            type: 'debt',
            amount: finalAmount,
            orderId: newOrder.id,
            note: `Giao hàng ghi nợ${itemsSummary ? ` (${itemsSummary})` : ''}`,
            previousDebt: newOrder.customerPreviousDebt,
            remainingDebt: newOrder.customerRemainingDebt
          });
        }

        await db.customers.update(currentCustomer.phone, updateData);
      }
    }
  );

  return newOrder;
};
