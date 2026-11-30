export function toHalfWidthDigits(raw) {
  return String(raw ?? '')
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[^\d]/g, '');
}

export function sanitizeIntegerInput(raw) {
  const digits = toHalfWidthDigits(raw);
  if (digits === '') return '';
  return digits.replace(/^0+(?=\d)/, '');
}

export function finalizeIntegerInput(raw, defaultValue = '') {
  const sanitized = sanitizeIntegerInput(raw);
  return sanitized === '' ? String(defaultValue ?? '') : sanitized;
}

export function validateIntegerRange(raw, { required = false, min, max } = {}) {
  const sanitized = sanitizeIntegerInput(raw);
  if (sanitized === '') {
    return required ? '数値を入力してください' : '';
  }
  const value = Number(sanitized);
  if (!Number.isSafeInteger(value)) return '整数で入力してください';
  if (min != null && value < Number(min)) return `${min}以上の整数を入力してください`;
  if (max != null && value > Number(max)) return `${max}以下の整数を入力してください`;
  return '';
}
