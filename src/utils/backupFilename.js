export function backupFilename(timestamp) {
  const local = new Date(timestamp);
  const pad = value => String(value).padStart(2, '0');
  const day = [local.getFullYear(), pad(local.getMonth() + 1), pad(local.getDate())].join('-');
  const time = [local.getHours(), local.getMinutes(), local.getSeconds()].map(pad).join('-');
  return `pos_pro_backup_${day}_${time}.json`;
}
