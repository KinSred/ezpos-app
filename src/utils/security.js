export const GLOBAL_SALT = 'EZPOS_SECURE_SALT_2026_V1';
export const CURRENT_PIN_HASH_VERSION = 3;
export const DEFAULT_PBKDF2_ITERATIONS = 100000;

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

export const createSecurePinRecord = async (pin, iterations = DEFAULT_PBKDF2_ITERATIONS) => {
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
    const computed = await derivePinPbkdf2(pinStr, user.pinSalt, user.pinIterations || DEFAULT_PBKDF2_ITERATIONS);
    const isValid = computed.toLowerCase() === user.pinHash.toLowerCase();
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
      const newRecord = await createSecurePinRecord(pinStr);
      return { isValid: true, needsMigration: true, newRecord };
    }
  }

  // Version 1: Legacy unsalted SHA-256
  const v1Hash = await legacyHashPin(pinStr);
  if (user.pinHash.toLowerCase() === v1Hash.toLowerCase()) {
    const newRecord = await createSecurePinRecord(pinStr);
    return { isValid: true, needsMigration: true, newRecord };
  }

  return { isValid: false, needsMigration: false };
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
