'use client';

import { useEffect, useRef, useState } from 'react';
import { finalizeIntegerInput, sanitizeIntegerInput, validateIntegerRange } from '../lib/numeric-input.mjs';

export function NumericInput({
  value,
  onChange,
  min,
  max,
  required = false,
  defaultOnBlur,
  placeholder,
  readOnly = false,
  disabled = false,
  id,
  className,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
}) {
  const propText = value === '' || value == null ? '' : String(value);
  const [text, setText] = useState(propText);
  const inputRef = useRef(null);
  const focusedRef = useRef(false);
  const composingRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current && !composingRef.current) {
      setText(propText);
    }
  }, [propText]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el || readOnly || disabled) return;
    el.setCustomValidity(validateIntegerRange(text, { required, min, max }));
  }, [text, required, min, max, readOnly, disabled]);

  const handleFocus = (event) => {
    focusedRef.current = true;
    if (!readOnly && !disabled) event.currentTarget.select();
  };

  const handleChange = (event) => {
    const raw = event.target.value;
    if (composingRef.current || event.nativeEvent?.isComposing) {
      setText(raw);
      return;
    }
    const sanitized = sanitizeIntegerInput(raw);
    setText(sanitized);
    onChange?.(sanitized);
  };

  const handleCompositionStart = () => {
    composingRef.current = true;
  };

  const handleCompositionEnd = (event) => {
    composingRef.current = false;
    const sanitized = sanitizeIntegerInput(event.currentTarget.value);
    setText(sanitized);
    onChange?.(sanitized);
  };

  const handleBlur = (event) => {
    focusedRef.current = false;
    composingRef.current = false;
    const next = defaultOnBlur !== undefined
      ? finalizeIntegerInput(event.currentTarget.value, defaultOnBlur)
      : sanitizeIntegerInput(event.currentTarget.value);
    setText(next);
    if (next !== propText) onChange?.(next);
  };

  return (
    <input
      ref={inputRef}
      id={id}
      type="text"
      inputMode="numeric"
      pattern={min != null && Number(min) >= 1 ? '[1-9][0-9]*' : '[0-9]*'}
      className={className}
      placeholder={placeholder}
      required={required}
      readOnly={readOnly}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-invalid={ariaInvalid}
      value={text}
      onFocus={handleFocus}
      onChange={handleChange}
      onCompositionStart={handleCompositionStart}
      onCompositionEnd={handleCompositionEnd}
      onBlur={handleBlur}
    />
  );
}
