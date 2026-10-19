'use client';

import { useEffect, useRef } from 'react';

export function formatWorkMinutes(value, mode = 'minutes') {
  const minutes = Math.max(0, Math.ceil(Number(value) || 0));
  return mode === 'hours' ? `${String(Math.floor(minutes / 60)).padStart(2, '0')}時${String(minutes % 60).padStart(2, '0')}分` : `${minutes}分`;
}

function WheelColumn({ label, value, min = 0, max = Infinity, onChange }) {
  const touchStart = useRef(null);
  const columnRef = useRef(null);
  const select = (next) => onChange(Math.max(min, Math.min(max, next)));
  useEffect(() => {
    const element = columnRef.current;
    if (!element) return;
    const wheel = (event) => {
      if (!element.contains(document.activeElement)) return;
      event.preventDefault();
      if (event.deltaY) select(value + (event.deltaY > 0 ? 1 : -1));
    };
    element.addEventListener('wheel', wheel, { passive: false });
    return () => element.removeEventListener('wheel', wheel);
  }, [value, min, max, onChange]);
  return <div ref={columnRef} className="minute-wheel-column" role="group" aria-label={label} onTouchStart={(event) => { touchStart.current = event.touches[0]?.clientY ?? null; }} onTouchEnd={(event) => {
    if (touchStart.current == null) return;
    const difference = touchStart.current - (event.changedTouches[0]?.clientY ?? touchStart.current);
    if (Math.abs(difference) > 15) select(value + Math.sign(difference) * Math.max(1, Math.round(Math.abs(difference) / 35)));
    touchStart.current = null;
  }}>
    <span className="minute-wheel-label">{label}</span>
    {[-1, 0, 1].map((offset) => <button key={offset} type="button" className={`minute-wheel-option${offset === 0 ? ' selected' : ''}`} disabled={value + offset < min || value + offset > max} aria-label={`${label} ${value + offset}`} aria-pressed={offset === 0} onClick={() => offset && select(value + offset)}>{value + offset < min || value + offset > max ? '—' : String(value + offset).padStart(2, '0')}</button>)}
  </div>;
}

export function MinuteWheelPicker({ label, value, mode, onChange, invalid }) {
  const minutes = Math.max(0, Math.ceil(Number(value) || 0));
  const change = (next) => onChange(String(next));
  return <div className="minute-picker" role="group" aria-label={`${label}の作業時間`} aria-invalid={invalid || undefined}>
    <div className="minute-wheel-columns">
      {mode === 'hours' ? <><WheelColumn label="時間" value={Math.floor(minutes / 60)} onChange={(hours) => change(hours * 60 + minutes % 60)} /><WheelColumn label="分" value={minutes % 60} max={59} onChange={(minute) => change(Math.floor(minutes / 60) * 60 + minute)} /></> : <WheelColumn label="分" value={minutes} onChange={change} />}
    </div>
    <label className="minute-direct">分数を直接入力<input type="text" inputMode="numeric" pattern="[0-9]*" value={value ?? ''} aria-label={`${label}の分数を直接入力`} aria-invalid={invalid || undefined} onChange={(event) => { if (/^\d*$/.test(event.target.value)) onChange(event.target.value); }} /></label>
  </div>;
}
