export const QUICK_MINUTES = [10, 30, 60];

export function toHalfWidthDigits(raw) {
  return String(raw ?? '')
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[^\d]/g, '');
}

export function sanitizeMinuteInput(raw) {
  const digits = toHalfWidthDigits(raw);
  if (digits === '') return '';
  return String(Number(digits));
}

export function finalizeMinuteInput(raw) {
  const sanitized = sanitizeMinuteInput(raw);
  return sanitized === '' ? '0' : sanitized;
}

export function toggleQuickMinute(currentRaw, preset) {
  const sanitized = sanitizeMinuteInput(currentRaw);
  const current = sanitized === '' ? null : Number(sanitized);
  return current === preset ? '0' : String(preset);
}
