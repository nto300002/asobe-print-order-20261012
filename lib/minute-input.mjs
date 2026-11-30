import { finalizeIntegerInput, sanitizeIntegerInput, toHalfWidthDigits } from './numeric-input.mjs';

export const QUICK_MINUTES = [10, 30, 60];

export { toHalfWidthDigits };

export function sanitizeMinuteInput(raw) {
  return sanitizeIntegerInput(raw);
}

export function finalizeMinuteInput(raw) {
  return finalizeIntegerInput(raw, '0');
}

export function toggleQuickMinute(currentRaw, preset) {
  const sanitized = sanitizeMinuteInput(currentRaw);
  const current = sanitized === '' ? null : Number(sanitized);
  return current === preset ? '0' : String(preset);
}
