import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidPrinterIp,
  isValidPrinterPort,
  isValidPrintBuffer
} from '../src/utils/printerValidation.js';

test('isValidPrinterIp accepts valid private and LAN IPv4 addresses', () => {
  assert.equal(isValidPrinterIp('192.168.1.100').valid, true);
  assert.equal(isValidPrinterIp('10.0.0.15').valid, true);
  assert.equal(isValidPrinterIp('172.16.0.50').valid, true);
  assert.equal(isValidPrinterIp(' 192.168.1.200 ').valid, true);
});

test('isValidPrinterIp rejects loopback and localhost addresses', () => {
  assert.equal(isValidPrinterIp('127.0.0.1').valid, false);
  assert.equal(isValidPrinterIp('127.0.0.2').valid, false);
  assert.equal(isValidPrinterIp('127.1.2.3').valid, false);
});

test('isValidPrinterIp rejects unspecified 0.0.0.0/8 addresses', () => {
  assert.equal(isValidPrinterIp('0.0.0.0').valid, false);
  assert.equal(isValidPrinterIp('0.1.2.3').valid, false);
});

test('isValidPrinterIp rejects link-local and cloud metadata addresses (169.254.0.0/16)', () => {
  assert.equal(isValidPrinterIp('169.254.169.254').valid, false);
  assert.equal(isValidPrinterIp('169.254.1.1').valid, false);
});

test('isValidPrinterIp rejects multicast and broadcast addresses', () => {
  assert.equal(isValidPrinterIp('224.0.0.1').valid, false);
  assert.equal(isValidPrinterIp('239.255.255.250').valid, false);
  assert.equal(isValidPrinterIp('240.0.0.1').valid, false);
  assert.equal(isValidPrinterIp('255.255.255.255').valid, false);
});

test('isValidPrinterIp rejects octets > 255 or with invalid characters', () => {
  assert.equal(isValidPrinterIp('999.999.999.999').valid, false);
  assert.equal(isValidPrinterIp('256.1.1.1').valid, false);
  assert.equal(isValidPrinterIp('192.168.1.256').valid, false);
  assert.equal(isValidPrinterIp('192.168.1.abc').valid, false);
  assert.equal(isValidPrinterIp('192.168..1').valid, false);
  assert.equal(isValidPrinterIp('192.168.1').valid, false);
  assert.equal(isValidPrinterIp('192.168.1.1.1').valid, false);
});

test('isValidPrinterIp rejects octets with leading zeros (prevent octal confusion)', () => {
  assert.equal(isValidPrinterIp('192.168.01.1').valid, false);
  assert.equal(isValidPrinterIp('192.168.001.1').valid, false);
  // Single zero is valid
  assert.equal(isValidPrinterIp('192.168.0.1').valid, true);
});

test('isValidPrinterPort validates ports from 1 to 65535', () => {
  assert.equal(isValidPrinterPort(9100).valid, true);
  assert.equal(isValidPrinterPort('9100').valid, true);
  assert.equal(isValidPrinterPort(80).valid, true);
  assert.equal(isValidPrinterPort(65535).valid, true);

  assert.equal(isValidPrinterPort(0).valid, false);
  assert.equal(isValidPrinterPort(-1).valid, false);
  assert.equal(isValidPrinterPort(65536).valid, false);
  assert.equal(isValidPrinterPort('invalid').valid, false);
  assert.equal(isValidPrinterPort(3.14).valid, false);
});

test('isValidPrintBuffer validates byte array and size limits', () => {
  assert.equal(isValidPrintBuffer([27, 64, 10]).valid, true);

  // Empty buffer
  assert.equal(isValidPrintBuffer([]).valid, false);
  assert.equal(isValidPrintBuffer(null).valid, false);

  // Invalid byte values
  assert.equal(isValidPrintBuffer([256]).valid, false);
  assert.equal(isValidPrintBuffer([-1]).valid, false);
  assert.equal(isValidPrintBuffer(['27']).valid, false);

  // Exceeding 2MB
  const oversizeBuffer = new Array(2 * 1024 * 1024 + 1).fill(0);
  assert.equal(isValidPrintBuffer(oversizeBuffer).valid, false);
});
