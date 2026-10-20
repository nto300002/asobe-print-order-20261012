import test from 'node:test';
import assert from 'node:assert/strict';
import { ActionValidationError, actionErrorResponse } from '../lib/action-errors.mjs';

test('expected input errors stay Japanese and use 400', async () => {
  const response = actionErrorResponse(new ActionValidationError('枚数を確認してください'));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: '枚数を確認してください' });
});

test('unexpected infrastructure errors never expose their message', async () => {
  const response = actionErrorResponse(new Error('SQLITE_ERROR secret table name'));
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: '保存できませんでした。時間をおいて再試行してください' });
});
