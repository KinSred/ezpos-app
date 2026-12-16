const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Method to trigger a silent print via the main process
  silentPrint: (order) => ipcRenderer.invoke('print-receipt', order),
  
  // Method to send raw ESC/POS bytes over TCP
  printRawTcp: (data) => ipcRenderer.invoke('print-raw-tcp', data),

  // Method to send raw ESC/POS bytes over USB
  printRawUsb: (data) => ipcRenderer.invoke('print-raw-usb', data),
  
  // Explicit configuration action for trusted printers in main process
  setPrinterConfig: (configs) => ipcRenderer.invoke('set-printer-config', configs),
  registerPrinterDestinations: (destinations) => ipcRenderer.invoke('set-printer-config', destinations),

  // Open allowlisted EzManager legal pages in the system browser
  openExternalLegal: (url) => ipcRenderer.invoke('open-external-legal', url),

  // Auto Updater methods
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateMessage: (callback) => {
    ipcRenderer.on('update-message', (event, message) => callback(message));
    return () => ipcRenderer.removeAllListeners('update-message');
  }
});
