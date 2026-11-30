'use client';

import { useEffect, useRef, useState } from 'react';
import { removeToast, subscribeToasts } from '../lib/toast-store.mjs';

const META = {
  success: { icon: '✓', title: '成功', role: 'status', live: 'polite' },
  error: { icon: '✕', title: 'エラー', role: 'alert', live: 'assertive' },
  warning: { icon: '!', title: '注意', role: 'alert', live: 'polite' },
  info: { icon: 'i', title: 'お知らせ', role: 'status', live: 'polite' },
};

function ToastItem({ toast }) {
  const meta = META[toast.type] || META.info;
  const [paused, setPaused] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    if (!toast.duration || toast.duration <= 0 || paused) return undefined;
    timerRef.current = setTimeout(() => removeToast(toast.id), toast.duration);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [toast.id, toast.duration, paused]);

  return (
    <div
      className={`toast-item toast-${toast.type}`}
      role={meta.role}
      aria-live={meta.live}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <span className="toast-icon" aria-hidden="true">{meta.icon}</span>
      <div className="toast-body">
        <strong className="toast-title">{meta.title}</strong>
        <p className="toast-message">{toast.message}</p>
      </div>
      <button
        type="button"
        className="toast-close"
        aria-label="通知を閉じる"
        onClick={() => removeToast(toast.id)}
      >
        ×
      </button>
    </div>
  );
}

export function ToastHotbar() {
  const [toasts, setToasts] = useState([]);

  useEffect(() => subscribeToasts(setToasts), []);

  if (!toasts.length) return null;

  return (
    <div className="toast-hotbar" aria-label="操作結果の通知">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
