/**
 * Strict IPv4 and port validation for ESC/POS network printing.
 * Prevents SSRF, loopback access, cloud metadata theft, and arbitrary network scanning.
 */
export const isValidPrinterIp = (ip) => {
  if (typeof ip !== 'string') {
    return { valid: false, error: 'Địa chỉ IP phải là dạng chuỗi ký tự' };
  }

  const cleanIp = ip.trim();
  if (!cleanIp || cleanIp.length > 15) {
    return { valid: false, error: 'Độ dài địa chỉ IP không hợp lệ' };
  }

  // Strict 4-octet IPv4 format
  const parts = cleanIp.split('.');
  if (parts.length !== 4) {
    return { valid: false, error: 'Địa chỉ IP phải gồm 4 nhóm số phân cách bởi dấu chấm' };
  }

  const octets = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) {
      return { valid: false, error: 'Nhóm số IP chỉ được chứa chữ số' };
    }
    if (part.length > 1 && part.startsWith('0')) {
      return { valid: false, error: 'Không cho phép số 0 đứng đầu trong nhóm số IP' };
    }
    const num = Number(part);
    if (!Number.isInteger(num) || num < 0 || num > 255) {
      return { valid: false, error: 'Nhóm số IP phải nằm trong khoảng từ 0 đến 255' };
    }
    octets.push(num);
  }

  const [o0, o1] = octets;

  // 1. Block 0.0.0.0/8 (Unspecified address / current network)
  if (o0 === 0) {
    return { valid: false, error: 'Không cho phép kết nối đến địa chỉ 0.0.0.0/8' };
  }

  // 2. Block 127.0.0.0/8 (Loopback / localhost)
  if (o0 === 127) {
    return { valid: false, error: 'Không cho phép kết nối đến địa chỉ Loopback (127.0.0.0/8)' };
  }

  // 3. Block 169.254.0.0/16 (Link-Local & Cloud Metadata, e.g. 169.254.169.254)
  if (o0 === 169 && o1 === 254) {
    return { valid: false, error: 'Không cho phép kết nối đến địa chỉ Link-Local hoặc Cloud Metadata (169.254.0.0/16)' };
  }

  // 4. Block 224.0.0.0/4 (Multicast 224.0.0.0 - 239.255.255.255)
  if (o0 >= 224 && o0 <= 239) {
    return { valid: false, error: 'Không cho phép kết nối đến địa chỉ Multicast (224.0.0.0/4)' };
  }

  // 5. Block 240.0.0.0/4 (Reserved) and 255.255.255.255 (Broadcast)
  if (o0 >= 240) {
    return { valid: false, error: 'Không cho phép kết nối đến địa chỉ Broadcast hoặc Reserved' };
  }

  return { valid: true, ip: cleanIp };
};

export const isValidPrinterPort = (port = 9100) => {
  const normalizedPort = Number(port);
  if (!Number.isInteger(normalizedPort) || normalizedPort < 1 || normalizedPort > 65535) {
    return { valid: false, error: 'Cổng kết nối máy in phải là số nguyên từ 1 đến 65535' };
  }
  return { valid: true, port: normalizedPort };
};

export const isValidPrintBuffer = (bufferData, maxBytes = 2 * 1024 * 1024) => {
  if (!Array.isArray(bufferData) || bufferData.length === 0) {
    return { valid: false, error: 'Dữ liệu in không được để trống' };
  }
  if (bufferData.length > maxBytes) {
    return { valid: false, error: `Kích thước dữ liệu in vượt quá giới hạn cho phép (${Math.round(maxBytes / 1024 / 1024)}MB)` };
  }
  if (!bufferData.every(byte => Number.isInteger(byte) && byte >= 0 && byte <= 255)) {
    return { valid: false, error: 'Dữ liệu in chứa byte không hợp lệ' };
  }
  return { valid: true };
};
