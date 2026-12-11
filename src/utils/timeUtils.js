export function getTodayIsoDate() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function offsetIsoDate(daysFromToday, baseIso = getTodayIsoDate()) {
  const [y, m, d] = baseIso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + daysFromToday);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function timeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function minutesToTime(totalMinutes) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const hours = String(Math.floor(clamped / 60)).padStart(2, '0');
  const minutes = String(clamped % 60).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function formatTime12h(timeStr) {
  const mins = timeToMinutes(timeStr);
  if (mins === null) return timeStr || '';
  const hours24 = Math.floor(mins / 60);
  const minutes = String(mins % 60).padStart(2, '0');
  const suffix = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${minutes} ${suffix}`;
}

export function formatDateLabel(isoDate) {
  if (!isoDate) return '';
  if (isoDate === getTodayIsoDate()) return 'Today';
  if (isoDate === offsetIsoDate(1)) return 'Tomorrow';
  const [year, month, day] = isoDate.split('-').map(Number);
  if (!year || !month || !day) return isoDate;
  return new Date(year, month - 1, day).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function doTimeRangesOverlap(newStart, newEnd, existingStart, existingEnd) {
  const nStart = timeToMinutes(newStart);
  const nEnd = timeToMinutes(newEnd);
  const eStart = timeToMinutes(existingStart);
  const eEnd = timeToMinutes(existingEnd);
  if (nStart === null || nEnd === null || eStart === null || eEnd === null) {
    return false;
  }
  return nStart < eEnd && nEnd > eStart;
}

export function normalizeMobileNumber(mobile = '') {
  return String(mobile).replace(/\D/g, '');
}
