import { normalizeNumber } from './format.js';

/** Quantity values use a decimal point in the POS UI. Currency normalization
 * intentionally removes dots as thousands separators, so it must not be used
 * for quantities such as "1.5".
 */
export const normalizeQuantity = (value) => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;

  const normalized = value.trim().replace(',', '.');
  const result = Number(normalized);
  return Number.isFinite(result) ? result : 0;
};

/**
 * Stable key for both new orders (which persist cartId) and legacy orders.
 */
export const getOrderItemKey = (item, index = 0) => {
  if (item?.cartId) return String(item.cartId);
  const identity = item?.id ?? item?.barcode ?? 'item';
  const mode = item?.sellMode || (item?.isWholesale ? 'wholesale' : 'base');
  return `${identity}-${mode}-${index}`;
};

/**
 * Calculate a proportional refund from the order's current payable total.
 * This keeps order-level discounts, points, VAT, promotions and surcharge
 * proportionally represented, including for legacy orders.
 */
export const calculateReturnRefund = (order, quantitiesByKey = {}) => {
  const items = Array.isArray(order?.items) ? order.items : [];
  let remainingGross = 0;
  let returnedGross = 0;

  items.forEach((item, index) => {
    const quantity = Math.max(0, normalizeQuantity(item.qty ?? item.quantity));
    const price = Math.max(0, normalizeNumber(item.price ?? item.unitPrice));
    const returnQty = Math.min(
      quantity,
      Math.max(0, normalizeQuantity(quantitiesByKey[getOrderItemKey(item, index)]))
    );

    remainingGross += quantity * price;
    returnedGross += returnQty * price;
  });

  const returnRatio = remainingGross > 0
    ? Math.min(1, returnedGross / remainingGross)
    : 0;
  const currentTotal = Math.max(0, normalizeNumber(order?.total));

  return {
    returnedGross,
    remainingGross,
    returnRatio,
    refundAmount: Math.round(currentTotal * returnRatio)
  };
};

export const getStockQuantity = (item, product) => {
  const quantity = Math.max(0, normalizeQuantity(item?.qty ?? item?.quantity));
  const mode = item?.sellMode || (item?.isWholesale ? 'wholesale' : 'base');
  let conversion = 1;
  if (mode === 'wholesale') conversion = normalizeQuantity(product?.wholesaleConversionRate) || 1;
  if (mode === 'mid') conversion = normalizeQuantity(product?.midConversionRate) || 1;
  return quantity * conversion;
};

export const hasCustomPrice = (item) => {
  return item?.customPrice !== undefined &&
    item?.customPrice !== null &&
    item?.customPrice !== '';
};

export const getCustomPriceValue = (item) => {
  if (!hasCustomPrice(item)) return null;
  return Math.max(0, normalizeNumber(item.customPrice));
};

/**
 * Deterministic pricing calculation honoring exact business precedence:
 * 1. Mode/payment method base price
 * 2. Customer special price
 * 3. Custom price override (if set, ignores tiered quantity discount)
 * 4. Manual custom discount (if set, takes precedence over tiered quantity discount)
 * 5. Quantity tier discount (applied only when no custom price is set and custom discount is 0)
 * Result is always a non-negative integer VND amount.
 */
export const calculateItemPrice = ({ item, isCredit = false, customer = null }) => {
  if (!item) return 0;
  const sellMode = item.sellMode || (item.isWholesale ? 'wholesale' : 'base');
  const isWholesale = sellMode === 'wholesale';
  const isMid = sellMode === 'mid';

  let basePrice;
  if (isCredit) {
    basePrice = isWholesale
      ? (item.wholesaleCreditPrice ?? item.wholesalePrice ?? item.price)
      : isMid
        ? (item.midCreditPrice ?? item.midPrice ?? item.price)
        : (item.creditPrice ?? item.price);
  } else {
    basePrice = isWholesale
      ? (item.wholesalePrice ?? item.price)
      : isMid
        ? (item.midPrice ?? item.price)
        : item.price;
  }
  basePrice = Math.max(0, normalizeNumber(basePrice));

  // 1. Customer special price for this product and unit mode
  if (customer?.specialPrices?.[item.id]?.[sellMode] !== undefined) {
    basePrice = Math.max(0, normalizeNumber(customer.specialPrices[item.id][sellMode]));
  }

  // 2. Custom price override (0 is a valid custom price; null, undefined, '' mean no custom price)
  if (hasCustomPrice(item)) {
    basePrice = getCustomPriceValue(item);
  }

  // 3. Custom discount vs Quantity tiered discount
  if (item.customDiscount !== undefined && Number(item.customDiscount) > 0) {
    basePrice = Math.max(0, basePrice - normalizeNumber(item.customDiscount));
  } else if (!hasCustomPrice(item) && Array.isArray(item.quantityDiscounts) && item.quantityDiscounts.length > 0) {
    const qty = normalizeQuantity(item.qty ?? item.quantity);
    const sortedTiers = [...item.quantityDiscounts].sort((a, b) => {
      const bQty = Number(b.minQty ?? b.quantity) || 0;
      const aQty = Number(a.minQty ?? a.quantity) || 0;
      return bQty - aQty;
    });
    const matchingTier = sortedTiers.find(tier => {
      const min = Number(tier.minQty ?? tier.quantity) || 0;
      return qty >= min;
    });
    if (matchingTier) {
      if (matchingTier.discountAmount !== undefined) {
        basePrice = Math.max(0, basePrice - Math.max(0, normalizeNumber(matchingTier.discountAmount)));
      } else if (matchingTier.price !== undefined && Number(matchingTier.price) < basePrice) {
        basePrice = Math.max(0, normalizeNumber(matchingTier.price));
      }
    }
  }

  return Math.round(basePrice);
};
