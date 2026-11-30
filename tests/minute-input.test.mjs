import test from 'node:test';
import assert from 'node:assert/strict';
import {
  finalizeMinuteInput,
  QUICK_MINUTES,
  sanitizeMinuteInput,
  toggleQuickMinute,
  toHalfWidthDigits,
} from '../lib/minute-input.mjs';

test('全角数字を半角数字へ変換し、数字以外の文字を除去する', () => {
  assert.equal(toHalfWidthDigits('２５'), '25');
  assert.equal(toHalfWidthDigits('１２０分'), '120');
  assert.equal(toHalfWidthDigits('abc-30.5'), '305');
  assert.equal(toHalfWidthDigits(''), '');
  assert.equal(toHalfWidthDigits(null), '');
});

test('入力中の先頭ゼロを整理しつつ空欄は維持する', () => {
  assert.equal(sanitizeMinuteInput(''), '');
  assert.equal(sanitizeMinuteInput('0'), '0');
  assert.equal(sanitizeMinuteInput('00'), '0');
  assert.equal(sanitizeMinuteInput('025'), '25');
  assert.equal(sanitizeMinuteInput('０２５'), '25');
  assert.equal(sanitizeMinuteInput('120'), '120');
});

test('確定時（blur）は空欄を0にし、数値文字列を正規化する', () => {
  assert.equal(finalizeMinuteInput(''), '0');
  assert.equal(finalizeMinuteInput(undefined), '0');
  assert.equal(finalizeMinuteInput('００'), '0');
  assert.equal(finalizeMinuteInput('００７'), '7');
  assert.equal(finalizeMinuteInput('４５分'), '45');
});

test('簡易分数ボタンは未選択ならセット、選択中なら0へトグルする', () => {
  assert.deepEqual(QUICK_MINUTES, [10, 30, 60]);
  assert.equal(toggleQuickMinute('0', 10), '10');
  assert.equal(toggleQuickMinute('', 30), '30');
  assert.equal(toggleQuickMinute('10', 10), '0');
  assert.equal(toggleQuickMinute('10', 30), '30');
  assert.equal(toggleQuickMinute('60', 60), '0');
});
