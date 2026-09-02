import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isValidPrinterIp,
  isValidPrinterPort,
  isValidPrintBuffer,
  authorizePrinterDestination
} from '../src/utils/printerValidation.js';

test('isValidPrinterIp accepts valid RFC 1918 private LAN IPv4 addresses', () => {
  // 192.168.0.0/16
  assert.equal(isValidPrinterIp('192.168.1.100').valid, true);
  assert.equal(isValidPrinterIp(' 192.168.1.200 ').valid, true);
  // 10.0.0.0/8
  assert.equal(isValidPrinterIp('10.0.0.15').valid, true);
  assert.equal(isValidPrinterIp('10.254.1.1').valid, true);
  // 172.16.0.0/12
  assert.equal(isValidPrinterIp('172.16.0.50').valid, true);
  assert.equal(isValidPrinterIp('172.31.255.1').valid, true);
});

test('isValidPrinterIp rejects public WAN / Internet IPs (anti-SSRF pivoting)', () => {
  assert.equal(isValidPrinterIp('8.8.8.8').valid, false);
  assert.equal(isValidPrinterIp('1.1.1.1').valid, false);
  assert.equal(isValidPrinterIp('203.0.113.195').valid, false);
  assert.equal(isValidPrinterIp('142.250.190.46').valid, false);
  // 172.32.0.1 is public, not in 172.16.0.0/12
  assert.equal(isValidPrinterIp('172.32.0.1').valid, false);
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

test('isValidPrinterPort restricts to verified ESC/POS printer port 9100 only', () => {
  // Standard allowed port
  assert.equal(isValidPrinterPort(9100).valid, true);
  assert.equal(isValidPrinterPort('9100').valid, true);

  // Ports outside standard policy MUST BE BLOCKED (minimum necessary capability)
  assert.equal(isValidPrinterPort(9101).valid, false);
  assert.equal(isValidPrinterPort(4000).valid, false);
  assert.equal(isValidPrinterPort(8000).valid, false);

  // Common service / administrative ports MUST BE BLOCKED
  assert.equal(isValidPrinterPort(22).valid, false); // SSH
  assert.equal(isValidPrinterPort(23).valid, false); // Telnet
  assert.equal(isValidPrinterPort(25).valid, false); // SMTP
  assert.equal(isValidPrinterPort(80).valid, false); // HTTP
  assert.equal(isValidPrinterPort(443).valid, false); // HTTPS
  assert.equal(isValidPrinterPort(445).valid, false); // SMB
  assert.equal(isValidPrinterPort(3306).valid, false); // MySQL
  assert.equal(isValidPrinterPort(3389).valid, false); // RDP
  assert.equal(isValidPrinterPort(5432).valid, false); // PostgreSQL
  assert.equal(isValidPrinterPort(6379).valid, false); // Redis
  assert.equal(isValidPrinterPort(8080).valid, false); // HTTP-Alt

  // Out of bounds / non-integers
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

// ==========================================
// PRINTER CAPABILITY AUTHORIZATION TESTS
// ==========================================

test('authorizePrinterDestination allows configured printer and looks up trusted destination', () => {
  const registeredPrinters = new Map([
    ['printer-kitchen', { id: 'printer-kitchen', ip: '192.168.1.100', port: 9100, name: 'Bếp' }]
  ]);

  const auth = authorizePrinterDestination({
    printerId: 'printer-kitchen',
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, true);
  assert.equal(auth.target.ip, '192.168.1.100');
  assert.equal(auth.target.port, 9100);
});

test('authorizePrinterDestination denies unregistered RFC1918 printer', () => {
  const registeredPrinters = new Map([
    ['1', { id: '1', ip: '192.168.1.50', port: 9100 }]
  ]);

  const auth = authorizePrinterDestination({
    printerId: '2', // Not configured
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, false);
  assert.match(auth.error, /chưa được cấu hình hoặc không nằm trong danh mục/);
});

test('authorizePrinterDestination denies tampered destination (registered printer A, requested destination B)', () => {
  const registeredPrinters = new Map([
    ['printer-1', { id: 'printer-1', ip: '192.168.1.100', port: 9100 }]
  ]);

  // Caller requests printer-1 but attempts to redirect traffic to internal server 192.168.1.200
  const auth = authorizePrinterDestination({
    printerId: 'printer-1',
    requestedDestination: { ip: '192.168.1.200', port: 9100 },
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, false);
  assert.match(auth.error, /không khớp với cấu hình máy in đã ủy quyền/);
});

test('authorizePrinterDestination denies missing printerId', () => {
  const registeredPrinters = new Map([
    ['1', { id: '1', ip: '192.168.1.10', port: 9100 }]
  ]);

  assert.equal(authorizePrinterDestination({ printerId: null, registeredPrintersMap: registeredPrinters }).authorized, false);
  assert.equal(authorizePrinterDestination({ printerId: '', registeredPrintersMap: registeredPrinters }).authorized, false);
  assert.equal(authorizePrinterDestination({ printerId: undefined, registeredPrintersMap: registeredPrinters }).authorized, false);
});

test('authorizePrinterDestination denies printer configured with public WAN IP', () => {
  const registeredPrinters = new Map([
    ['bad-wan', { id: 'bad-wan', ip: '8.8.8.8', port: 9100 }]
  ]);

  const auth = authorizePrinterDestination({
    printerId: 'bad-wan',
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, false);
  assert.match(auth.error, /IP cấu hình không hợp lệ/);
});

test('authorizePrinterDestination denies printer configured with loopback IP', () => {
  const registeredPrinters = new Map([
    ['bad-loopback', { id: 'bad-loopback', ip: '127.0.0.1', port: 9100 }]
  ]);

  const auth = authorizePrinterDestination({
    printerId: 'bad-loopback',
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, false);
  assert.match(auth.error, /Loopback/);
});

test('authorizePrinterDestination denies printer configured with forbidden port', () => {
  const registeredPrinters = new Map([
    ['bad-port', { id: 'bad-port', ip: '192.168.1.50', port: 22 }] // SSH port
  ]);

  const auth = authorizePrinterDestination({
    printerId: 'bad-port',
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, false);
  assert.match(auth.error, /cổng cấu hình không hợp lệ/);
});

test('authorizePrinterDestination allows correct printerId with matching destination', () => {
  const registeredPrinters = new Map([
    ['printer-cashier', { id: 'printer-cashier', ip: '10.0.0.50', port: 9100 }]
  ]);

  const auth = authorizePrinterDestination({
    printerId: 'printer-cashier',
    requestedDestination: { ip: '10.0.0.50', port: 9100 },
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, true);
  assert.equal(auth.target.ip, '10.0.0.50');
  assert.equal(auth.target.port, 9100);
});

test('authorizePrinterDestination strictly resolves destination from trusted configuration when requestedDestination is null', () => {
  const registeredPrinters = new Map([
    ['lan-1', { id: 'lan-1', ip: '192.168.1.188', port: 9100, name: 'Quầy bar' }]
  ]);

  // Normal execution: renderer provides only printerId, NO destination
  const auth = authorizePrinterDestination({
    printerId: 'lan-1',
    requestedDestination: null,
    registeredPrintersMap: registeredPrinters
  });

  assert.equal(auth.authorized, true);
  assert.equal(auth.target.ip, '192.168.1.188');
  assert.equal(auth.target.port, 9100);
  assert.equal(auth.target.name, 'Quầy bar');
});

test('printer configuration validation accepts only valid RFC1918 and port 9100 records', () => {
  const rawConfigs = [
    { id: 'p1', ip: '192.168.1.10', port: 9100, name: 'Bar' }, // VALID
    { id: 'p2', ip: '8.8.8.8', port: 9100, name: 'Public WAN' }, // INVALID IP
    { id: 'p3', ip: '192.168.1.11', port: 80, name: 'Web port' }, // INVALID PORT
    { id: '', ip: '192.168.1.12', port: 9100, name: 'No ID' }, // INVALID ID
    { id: 'p4', ip: '10.0.0.100', port: 9100, name: 'Kitchen' } // VALID
  ];

  const validPrinters = new Map();
  for (const item of rawConfigs) {
    if (item && item.id) {
      const idKey = String(item.id).trim();
      const ipVal = isValidPrinterIp(item.ip);
      const portVal = isValidPrinterPort(item.port || 9100);
      if (ipVal.valid && portVal.valid) {
        validPrinters.set(idKey, {
          id: idKey,
          ip: ipVal.ip,
          port: portVal.port,
          name: item.name
        });
      }
    }
  }

  assert.equal(validPrinters.size, 2);
  assert.ok(validPrinters.has('p1'));
  assert.ok(validPrinters.has('p4'));
  assert.ok(!validPrinters.has('p2'));
  assert.ok(!validPrinters.has('p3'));
  assert.ok(!validPrinters.has(''));
});
