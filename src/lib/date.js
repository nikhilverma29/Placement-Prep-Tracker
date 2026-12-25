import { getLockWindow, shiftDateKey } from '../../shared/prepPillars.js';

export { getLockWindow, shiftDateKey };

export function getTodayKey(timeZone = 'Asia/Kolkata') {
  return getLockWindow(new Date(), timeZone).todayKey;
}

export function formatDisplayDate(dateKey) {
  if (!dateKey) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatShortDate(dateKey) {
  if (!dateKey) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}
