export const GLOBAL_SALT = 'EZPOS_SECURE_SALT_2026_V1';
export const CURRENT_PIN_HASH_VERSION = 3;
// OWASP recommended work factor for PBKDF2-HMAC-SHA-256 (600,000 iterations ~ 230ms)
export const CURRENT_PBKDF2_ITERATIONS = 600000;
export const DEFAULT_PBKDF2_ITERATIONS = 600000;

const getCrypto = () => {
  if (typeof globalThis !== 'undefined' && globalThis.crypto) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API is not available in current environment');
};

export const legacyHashPin = async (pin) => {
  const cryptoObj = getCrypto();
  const encoder = new TextEncoder();
  const data = encoder.encode(String(pin));
  const hashBuffer = await cryptoObj.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
};

export const hashPin = async (pin) => {
  const cryptoObj = getCrypto();
  const encoder = new TextEncoder();
  const data = encoder.encode(String(pin) + GLOBAL_SALT);
  const hashBuffer = await cryptoObj.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
};

export const generateRandomSaltHex = (byteLength = 16) => {
  const cryptoObj = getCrypto();
  const bytes = new Uint8Array(byteLength);
  cryptoObj.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
};

const hexToBytes = (hex) => {
  if (typeof hex !== 'string' || hex.length % 2 !== 0) return new Uint8Array(0);
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16);
  }
  return bytes;
};

export const derivePinPbkdf2 = async (pin, saltHex, iterations = DEFAULT_PBKDF2_ITERATIONS) => {
  const cryptoObj = getCrypto();
  const encoder = new TextEncoder();
  const saltBytes = hexToBytes(saltHex);
  const pinBytes = encoder.encode(String(pin));

  const keyMaterial = await cryptoObj.subtle.importKey(
    'raw',
    pinBytes,
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await cryptoObj.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: Number(iterations) || DEFAULT_PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    keyMaterial,
    256
  );

  return Array.from(new Uint8Array(derivedBits), b => b.toString(16).padStart(2, '0')).join('');
};

export const createSecurePinRecord = async (pin, iterations = CURRENT_PBKDF2_ITERATIONS) => {
  const saltHex = generateRandomSaltHex(16);
  const pinHash = await derivePinPbkdf2(pin, saltHex, iterations);
  return {
    pinHash,
    pinSalt: saltHex,
    pinAlgorithm: 'PBKDF2-HMAC-SHA-256',
    pinIterations: iterations,
    pinHashVersion: CURRENT_PIN_HASH_VERSION
  };
};

export const HISTORICAL_SALTS = [
  'EZPOS_SECURE_SALT_2026_V1', // Commit 2181abc
  'EZPOS_SECRET_SALT_2024'     // Compatibility fallback
];

export const verifyAndMigrateUserPin = async (user, pin) => {
  if (!user || !user.pinHash) {
    return { isValid: false, needsMigration: false };
  }

  const pinStr = String(pin);

  // Version 3: PBKDF2 with user-specific salt
  if (user.pinHashVersion === CURRENT_PIN_HASH_VERSION && user.pinSalt) {
    const userIterations = Number(user.pinIterations) || 100000;
    const computed = await derivePinPbkdf2(pinStr, user.pinSalt, userIterations);
    const isValid = computed.toLowerCase() === user.pinHash.toLowerCase();

    // Opportunistic rehash to current target iteration count
    if (isValid && userIterations < CURRENT_PBKDF2_ITERATIONS) {
      const newRecord = await createSecurePinRecord(pinStr, CURRENT_PBKDF2_ITERATIONS);
      return { isValid: true, needsMigration: true, newRecord };
    }

    return { isValid, needsMigration: false };
  }

  // Version 2: SHA-256 with historical static salts
  const cryptoObj = getCrypto();
  for (const salt of HISTORICAL_SALTS) {
    const encoder = new TextEncoder();
    const data = encoder.encode(pinStr + salt);
    const hashBuffer = await cryptoObj.subtle.digest('SHA-256', data);
    const candidateHash = Array.from(new Uint8Array(hashBuffer), b => b.toString(16).padStart(2, '0')).join('');
    if (user.pinHash.toLowerCase() === candidateHash.toLowerCase()) {
      const newRecord = await createSecurePinRecord(pinStr, CURRENT_PBKDF2_ITERATIONS);
      return { isValid: true, needsMigration: true, newRecord };
    }
  }

  // Version 1: Legacy unsalted SHA-256
  const v1Hash = await legacyHashPin(pinStr);
  if (user.pinHash.toLowerCase() === v1Hash.toLowerCase()) {
    const newRecord = await createSecurePinRecord(pinStr, CURRENT_PBKDF2_ITERATIONS);
    return { isValid: true, needsMigration: true, newRecord };
  }

  return { isValid: false, needsMigration: false };
};

/**
 * Validates PIN policy:
 * - Admin/Manager: exactly 6 digits for new accounts and PIN updates.
 * - Cashier/Staff: 4 to 6 digits.
 * - Blocks default '0000'.
 */
export const validatePinPolicy = (pin, role) => {
  if (typeof pin !== 'string' || !/^\d+$/.test(pin)) {
    return { valid: false, error: 'Mã PIN chỉ được chứa các chữ số' };
  }
  if (pin === '0000') {
    return { valid: false, error: 'Không thể sử dụng mã PIN mặc định 0000' };
  }
  const isPrivileged = role === 'admin' || role === 'manager';
  if (isPrivileged) {
    if (pin.length !== 6) {
      return { valid: false, error: 'Mã PIN cho tài khoản Quản trị / Quản lý phải gồm đúng 6 chữ số' };
    }
  } else {
    if (pin.length < 4 || pin.length > 6) {
      return { valid: false, error: 'Mã PIN cho nhân viên phải gồm từ 4 đến 6 chữ số' };
    }
  }
  return { valid: true };
};

export const calculateLockoutDuration = (failedAttempts) => {
  const attempts = Number(failedAttempts) || 0;
  if (attempts < 5) return 0;
  if (attempts === 5) return 30 * 1000; // 30s
  if (attempts === 6) return 60 * 1000; // 60s
  if (attempts === 7) return 120 * 1000; // 2m
  return 300 * 1000; // max 5m
};

export const checkUserLockout = (user) => {
  const now = Date.now();
  if (user?.lockedUntil && Number(user.lockedUntil) > now) {
    const remainingSeconds = Math.ceil((Number(user.lockedUntil) - now) / 1000);
    return { isLocked: true, remainingSeconds };
  }
  return { isLocked: false, remainingSeconds: 0 };
};

export const getFailedLoginUpdate = (user) => {
  const attempts = (Number(user?.failedLoginAttempts) || 0) + 1;
  const lockoutMs = calculateLockoutDuration(attempts);
  const now = Date.now();
  return {
    failedLoginAttempts: attempts,
    lastFailedLoginAt: now,
    lockedUntil: lockoutMs > 0 ? now + lockoutMs : null
  };
};

export const getSuccessfulLoginUpdate = () => ({
  failedLoginAttempts: 0,
  lastFailedLoginAt: null,
  lockedUntil: null
});

export const getAdminUnlockUpdate = () => ({
  failedLoginAttempts: 0,
  lastFailedLoginAt: null,
  lockedUntil: null
});
