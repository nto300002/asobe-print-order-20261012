import test from 'node:test';
import assert from 'node:assert/strict';
import {
  finalizeIntegerInput,
  sanitizeIntegerInput,
  toHalfWidthDigits,
  validateIntegerRange,
} from '../lib/numeric-input.mjs';

test('全角数字を半角へ変換し非数字を除去する', () => {
  assert.equal(toHalfWidthDigits('０１２２'), '0122');
  assert.equal(toHalfWidthDigits('12a3'), '123');
  assert.equal(toHalfWidthDigits('¥1,320'), '1320');
  assert.equal(toHalfWidthDigits(''), '');
});

test('先頭ゼロを除去し、0単体と空欄は維持する', () => {
  assert.equal(sanitizeIntegerInput('0122'), '122');
  assert.equal(sanitizeIntegerInput('00'), '0');
  assert.equal(sanitizeIntegerInput('0'), '0');
  assert.equal(sanitizeIntegerInput('０１２'), '12');
  assert.equal(sanitizeIntegerInput('12a3'), '123');
  assert.equal(sanitizeIntegerInput(''), '');
});

test('finalizeIntegerInput は指定時のみ空欄をデフォルト補完する', () => {
  assert.equal(finalizeIntegerInput('', '0'), '0');
  assert.equal(finalizeIntegerInput(''), '');
  assert.equal(finalizeIntegerInput('007', '0'), '7');
});

test('validateIntegerRange は required / min / max を検証する', () => {
  assert.equal(validateIntegerRange('', { required: true, min: 1 }), '数値を入力してください');
  assert.equal(validateIntegerRange('', { required: false, min: 0 }), '');
  assert.equal(validateIntegerRange('0', { required: true, min: 1 }), '1以上の整数を入力してください');
  assert.equal(validateIntegerRange('1', { required: true, min: 1 }), '');
  assert.equal(validateIntegerRange('7', { required: true, min: 1, max: 6 }), '6以下の整数を入力してください');
  assert.equal(validateIntegerRange('6', { required: true, min: 1, max: 6 }), '');
});
