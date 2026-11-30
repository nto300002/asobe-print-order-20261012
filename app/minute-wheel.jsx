'use client';

import { useEffect, useRef, useState } from 'react';

const QUICK_MINUTES = [10, 30, 60];

function toHalfWidthDigits(raw) {
  return String(raw ?? '')
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[^\d]/g, '');
}

export function formatWorkMinutes(value, mode = 'minutes') {
  const minutes = Math.max(0, Math.ceil(Number(value) || 0));
  return mode === 'hours' ? `${String(Math.floor(minutes / 60)).padStart(2, '0')}時${String(minutes % 60).padStart(2, '0')}分` : `${minutes}分`;
}

export function MinuteQuickInput({ label, value, mode, onChange, invalid }) {
  const isEmptyProp = value === '' || value == null;
  const propText = isEmptyProp ? '' : String(value);
  const [text, setText] = useState(propText);
  const focusedRef = useRef(false);
  const composingRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current && !composingRef.current) {
      setText(propText);
    }
  }, [propText]);

  const digits = toHalfWidthDigits(text);
  const isEmpty = digits === '';
  const numericValue = isEmpty ? 0 : Math.max(0, Math.trunc(Number(digits) || 0));

  const commitPreset = (preset) => {
    const next = String(preset);
    composingRef.current = false;
    setText(next);
    onChange(next);
  };

  const handleChange = (event) => {
    const raw = event.target.value;
    if (composingRef.current || event.nativeEvent?.isComposing) {
      setText(raw);
      return;
    }
    const sanitized = toHalfWidthDigits(raw);
    setText(sanitized);
    onChange(sanitized);
  };

  const handleCompositionStart = () => {
    composingRef.current = true;
  };

  const handleCompositionEnd = (event) => {
    composingRef.current = false;
    const sanitized = toHalfWidthDigits(event.currentTarget.value);
    setText(sanitized);
    onChange(sanitized);
  };

  const handleBlur = (event) => {
    focusedRef.current = false;
    composingRef.current = false;
    const sanitized = toHalfWidthDigits(event.currentTarget.value);
    const normalized = sanitized === '' ? '0' : String(Number(sanitized));
    setText(normalized);
    onChange(normalized);
  };

  return <div className="minute-picker" role="group" aria-label={`${label}の作業時間`} aria-invalid={invalid || undefined}>
    <div className="minute-quick-buttons" role="group" aria-label={`${label}の簡易分数入力`}>
      {QUICK_MINUTES.map((preset) => (
        <button
          key={preset}
          type="button"
          className={`minute-quick-btn${!isEmpty && numericValue === preset ? ' selected' : ''}`}
          aria-pressed={!isEmpty && numericValue === preset}
          onClick={() => commitPreset(preset)}
        >
          {preset}分
        </button>
      ))}
    </div>
    <label className="minute-direct">
      <span>自由入力（未入力は0）</span>
      <span className="minute-direct-input-wrap">
        <input
          type="text"
          inputMode="numeric"
          placeholder="0"
          value={text}
          aria-label={`${label}の分数を自由入力`}
          aria-invalid={invalid || undefined}
          onFocus={() => { focusedRef.current = true; }}
          onChange={handleChange}
          onCompositionStart={handleCompositionStart}
          onCompositionEnd={handleCompositionEnd}
          onBlur={handleBlur}
        />
        <span className="minute-unit">分</span>
      </span>
    </label>
    {mode === 'hours' && <div className="minute-hours-hint">{formatWorkMinutes(numericValue, 'hours')}</div>}
  </div>;
}

export const MinuteWheelPicker = MinuteQuickInput;
