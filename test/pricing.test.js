import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateItemPrice, hasCustomPrice, getCustomPriceValue } from '../src/utils/order.js';

test('hasCustomPrice correctly identifies presence and absence of custom price', () => {
  // Absent cases
  assert.equal(hasCustomPrice({}), false);
  assert.equal(hasCustomPrice({ customPrice: undefined }), false);
  assert.equal(hasCustomPrice({ customPrice: null }), false);
  assert.equal(hasCustomPrice({ customPrice: '' }), false);

  // Present cases
  assert.equal(hasCustomPrice({ customPrice: 0 }), true);
  assert.equal(hasCustomPrice({ customPrice: '0' }), true);
  assert.equal(hasCustomPrice({ customPrice: 15000 }), true);
  assert.equal(hasCustomPrice({ customPrice: '25000' }), true);

  // Value extraction
  assert.equal(getCustomPriceValue({ customPrice: 0 }), 0);
  assert.equal(getCustomPriceValue({ customPrice: '15000' }), 15000);
  assert.equal(getCustomPriceValue({ customPrice: null }), null);
});

test('calculateItemPrice returns base price for base sellMode', () => {
  const item = { price: 20000, sellMode: 'base' };
  assert.equal(calculateItemPrice({ item }), 20000);
});

test('calculateItemPrice respects mid and wholesale prices in cash mode', () => {
  const item = {
    price: 50000,
    midPrice: 45000,
    wholesalePrice: 40000
  };

  assert.equal(calculateItemPrice({ item: { ...item, sellMode: 'base' } }), 50000);
  assert.equal(calculateItemPrice({ item: { ...item, sellMode: 'mid' } }), 45000);
  assert.equal(calculateItemPrice({ item: { ...item, sellMode: 'wholesale' } }), 40000);
});

test('calculateItemPrice respects credit prices in isCredit mode', () => {
  const item = {
    price: 50000,
    creditPrice: 55000,
    midPrice: 45000,
    midCreditPrice: 48000,
    wholesalePrice: 40000,
    wholesaleCreditPrice: 43000
  };

  assert.equal(calculateItemPrice({ item: { ...item, sellMode: 'base' }, isCredit: true }), 55000);
  assert.equal(calculateItemPrice({ item: { ...item, sellMode: 'mid' }, isCredit: true }), 48000);
  assert.equal(calculateItemPrice({ item: { ...item, sellMode: 'wholesale' }, isCredit: true }), 43000);
});

test('customer special price overrides catalog price', () => {
  const item = { id: 101, price: 100000, sellMode: 'base' };
  const customer = {
    specialPrices: {
      101: { base: 85000 }
    }
  };

  assert.equal(calculateItemPrice({ item, customer }), 85000);
});

test('customPrice explicitly overrides base and special price', () => {
  const item = {
    id: 101,
    price: 100000,
    sellMode: 'base',
    customPrice: 70000
  };
  const customer = {
    specialPrices: {
      101: { base: 85000 }
    }
  };

  assert.equal(calculateItemPrice({ item, customer }), 70000);
});

test('customPrice = 0 is a valid override and does not fall back to base or tier', () => {
  const item = {
    price: 50000,
    sellMode: 'base',
    qty: 10,
    customPrice: 0,
    quantityDiscounts: [{ minQty: 5, discountAmount: 5000 }]
  };

  assert.equal(calculateItemPrice({ item }), 0);
});

test('customPrice undefined, null, or empty string allows quantity tier to apply', () => {
  const baseTiers = [{ minQty: 5, discountAmount: 4000 }];

  const itemUndefined = { price: 30000, sellMode: 'base', qty: 6, customPrice: undefined, quantityDiscounts: baseTiers };
  assert.equal(calculateItemPrice({ item: itemUndefined }), 26000);

  const itemNull = { price: 30000, sellMode: 'base', qty: 6, customPrice: null, quantityDiscounts: baseTiers };
  assert.equal(calculateItemPrice({ item: itemNull }), 26000);

  const itemEmptyStr = { price: 30000, sellMode: 'base', qty: 6, customPrice: '', quantityDiscounts: baseTiers };
  assert.equal(calculateItemPrice({ item: itemEmptyStr }), 26000);
});

test('customDiscount reduces price directly', () => {
  const item = {
    price: 50000,
    sellMode: 'base',
    customDiscount: 5000
  };

  assert.equal(calculateItemPrice({ item }), 45000);
});

test('customPrice combined with customDiscount applies discount on top of customPrice', () => {
  const item = {
    price: 50000,
    sellMode: 'base',
    customPrice: 40000,
    customDiscount: 5000
  };

  assert.equal(calculateItemPrice({ item }), 35000);
});

test('quantity tier discount applies when threshold is met', () => {
  const item = {
    price: 50000,
    sellMode: 'base',
    qty: 10,
    quantityDiscounts: [
      { minQty: 5, discountAmount: 3000 },
      { minQty: 10, discountAmount: 7000 }
    ]
  };

  // Meets 10 tier -> discount is 7000
  assert.equal(calculateItemPrice({ item }), 43000);

  // Meets only 5 tier
  assert.equal(calculateItemPrice({ item: { ...item, qty: 6 } }), 47000);

  // Meets no tier
  assert.equal(calculateItemPrice({ item: { ...item, qty: 2 } }), 50000);
});

test('customPrice prevents quantity tier discount from stacking or overriding', () => {
  const item = {
    price: 50000,
    sellMode: 'base',
    qty: 10,
    customPrice: 42000,
    quantityDiscounts: [
      { minQty: 5, discountAmount: 3000 },
      { minQty: 10, discountAmount: 7000 }
    ]
  };

  // Must equal customPrice 42000, not 42000 - 7000
  assert.equal(calculateItemPrice({ item }), 42000);
});

test('customDiscount takes precedence over quantity tier discount', () => {
  const item = {
    price: 50000,
    sellMode: 'base',
    qty: 10,
    customDiscount: 2000,
    quantityDiscounts: [
      { minQty: 10, discountAmount: 7000 }
    ]
  };

  // Custom discount 2000 applies, tier discount does not compound
  assert.equal(calculateItemPrice({ item }), 48000);
});

test('prices never drop below zero and are rounded to integer VND', () => {
  const item = {
    price: 10000,
    sellMode: 'base',
    customDiscount: 15000
  };

  assert.equal(calculateItemPrice({ item }), 0);

  const decimalItem = {
    price: 10000.6,
    sellMode: 'base'
  };
  assert.equal(calculateItemPrice({ item: decimalItem }), 10001);
});
