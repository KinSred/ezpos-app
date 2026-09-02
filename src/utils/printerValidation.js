/**
 * Strict IPv4, LAN range, port validation, and capability authorization
 * for ESC/POS network printing.
 * Eliminates SSRF, WAN/public pivoting, loopback access, cloud metadata theft,
 * arbitrary LAN scanning, and unauthorized print destinations.
 */

// Commercial ESC/POS thermal printers strictly use port 9100 (RAW JetDirect).
// Enforce minimum necessary capability policy by restricting to port 9100.
export const ALLOWED_PRINTER_PORTS = new Set([9100]);

export const isPrivateLanIp = (octets) => {
  const [o0, o1] = octets;
  // 10.0.0.0/8 (10.0.0.0 - 10.255.255.255)
  if (o0 === 10) return true;
  // 172.16.0.0/12 (172.16.0.0 - 172.31.255.255)
  if (o0 === 172 && o1 >= 16 && o1 <= 31) return true;
  // 192.168.0.0/16 (192.168.0.0 - 192.168.255.255)
  if (o0 === 192 && o1 === 168) return true;
  return false;
};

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

  // 6. Restrict strictly to RFC 1918 Private LAN ranges
  // Thermal receipt printers are strictly LAN equipment. Reject public WAN/Internet IPs.
  if (!isPrivateLanIp(octets)) {
    return { valid: false, error: 'Chỉ cho phép kết nối máy in trong dải mạng nội bộ (LAN RFC 1918: 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16)' };
  }

  return { valid: true, ip: cleanIp };
};

export const isValidPrinterPort = (port = 9100) => {
  const normalizedPort = Number(port);
  if (!Number.isInteger(normalizedPort) || normalizedPort < 1 || normalizedPort > 65535) {
    return { valid: false, error: 'Cổng kết nối máy in phải là số nguyên từ 1 đến 65535' };
  }

  // Restrict to verified raw thermal printer ports; block all standard service / administrative ports
  if (!ALLOWED_PRINTER_PORTS.has(normalizedPort)) {
    return {
      valid: false,
      error: `Cổng ${normalizedPort} không phải cổng máy in ESC/POS hợp lệ (chỉ cho phép cổng: ${[...ALLOWED_PRINTER_PORTS].join(', ')})`
    };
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

/**
 * Pure authorization function used by Electron main process.
 * Verifies that the print execution request maps to a trusted, configured printer
 * and cannot be directed to an arbitrary destination.
 */
export const authorizePrinterDestination = ({
  printerId,
  requestedDestination = null,
  registeredPrintersMap = null
}) => {
  if (printerId === undefined || printerId === null || printerId === '') {
    return { authorized: false, error: 'Yêu cầu in thiếu printerId hợp lệ' };
  }

  const cleanId = String(printerId).trim();
  let configuredPrinter = null;

  if (registeredPrintersMap instanceof Map) {
    configuredPrinter = registeredPrintersMap.get(cleanId) || registeredPrintersMap.get(Number(cleanId));
  } else if (registeredPrintersMap && typeof registeredPrintersMap === 'object') {
    configuredPrinter = registeredPrintersMap[cleanId] || registeredPrintersMap[Number(cleanId)];
  }

  if (!configuredPrinter) {
    return {
      authorized: false,
      error: `Máy in "${cleanId}" chưa được cấu hình hoặc không nằm trong danh mục máy in được ủy quyền`
    };
  }

  const targetIp = configuredPrinter.ip;
  const targetPort = configuredPrinter.port || 9100;

  const ipCheck = isValidPrinterIp(targetIp);
  if (!ipCheck.valid) {
    return { authorized: false, error: `Máy in "${cleanId}" có IP cấu hình không hợp lệ: ${ipCheck.error}` };
  }

  const portCheck = isValidPrinterPort(targetPort);
  if (!portCheck.valid) {
    return { authorized: false, error: `Máy in "${cleanId}" có cổng cấu hình không hợp lệ: ${portCheck.error}` };
  }

  // If caller supplied destination parameters, verify they match trusted configuration (anti-tampering)
  if (requestedDestination) {
    if (requestedDestination.ip && String(requestedDestination.ip).trim() !== ipCheck.ip) {
      return {
        authorized: false,
        error: `Địa chỉ IP yêu cầu (${requestedDestination.ip}) không khớp với cấu hình máy in đã ủy quyền (${ipCheck.ip})`
      };
    }
    if (requestedDestination.port && Number(requestedDestination.port) !== portCheck.port) {
      return {
        authorized: false,
        error: `Cổng yêu cầu (${requestedDestination.port}) không khớp với cấu hình máy in đã ủy quyền (${portCheck.port})`
      };
    }
  }

  return {
    authorized: true,
    target: {
      printerId: cleanId,
      ip: ipCheck.ip,
      port: portCheck.port,
      name: configuredPrinter.name || 'Printer'
    }
  };
};
