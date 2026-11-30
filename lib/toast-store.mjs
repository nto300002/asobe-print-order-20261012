export const MAX_TOASTS = 4;

export const TOAST_DURATIONS = {
  success: 4500,
  info: 4500,
  warning: 6500,
  error: 8000,
};

let seq = 0;

export function createToast(type, message, options = {}) {
  const normalizedType = ['success', 'error', 'warning', 'info'].includes(type) ? type : 'info';
  const text = String(message ?? '').trim();
  if (!text) return null;
  const duration = options.duration ?? TOAST_DURATIONS[normalizedType];
  return {
    id: options.id || `toast-${Date.now()}-${++seq}`,
    type: normalizedType,
    message: text,
    duration,
  };
}

export function pushToast(list, toast, max = MAX_TOASTS) {
  if (!toast) return list;
  const withoutDuplicate = list.filter((item) => !(item.type === toast.type && item.message === toast.message));
  return [...withoutDuplicate, toast].slice(-max);
}

export function dismissToast(list, id) {
  return list.filter((item) => item.id !== id);
}

const listeners = new Set();
let currentToasts = [];

function emit() {
  for (const listener of listeners) listener(currentToasts);
}

export function subscribeToasts(listener) {
  listeners.add(listener);
  listener(currentToasts);
  return () => { listeners.delete(listener); };
}

export function showToast(type, message, options = {}) {
  const toast = createToast(type, message, options);
  if (!toast) return null;
  currentToasts = pushToast(currentToasts, toast);
  emit();
  return toast.id;
}

export function removeToast(id) {
  currentToasts = dismissToast(currentToasts, id);
  emit();
}

export function clearToasts() {
  currentToasts = [];
  emit();
}

export const notifySuccess = (message, options) => showToast('success', message, options);
export const notifyError = (message, options) => showToast('error', message, options);
export const notifyWarning = (message, options) => showToast('warning', message, options);
export const notifyInfo = (message, options) => showToast('info', message, options);
