import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearToasts,
  createToast,
  dismissToast,
  MAX_TOASTS,
  notifyError,
  notifySuccess,
  notifyWarning,
  pushToast,
  removeToast,
  subscribeToasts,
  TOAST_DURATIONS,
} from '../lib/toast-store.mjs';

test('createToast は種別ごとのデフォルト表示時間を設定し、空文字は無視する', () => {
  assert.equal(createToast('success', ''), null);
  assert.equal(createToast('error', '   '), null);
  const ok = createToast('success', '保存しました');
  assert.equal(ok.type, 'success');
  assert.equal(ok.duration, TOAST_DURATIONS.success);
  const err = createToast('error', '失敗しました');
  assert.equal(err.type, 'error');
  assert.equal(err.duration, TOAST_DURATIONS.error);
});

test('pushToast は重複メッセージをまとめ、最大件数（MAX_TOASTS）を超えない', () => {
  let list = [];
  list = pushToast(list, createToast('success', '保存しました', { id: 'a' }));
  list = pushToast(list, createToast('success', '保存しました', { id: 'b' }));
  assert.equal(list.length, 1);
  assert.equal(list[0].id, 'b');

  for (let i = 0; i < MAX_TOASTS + 2; i += 1) {
    list = pushToast(list, createToast('error', `エラー ${i}`, { id: `e-${i}` }));
  }
  assert.equal(list.length, MAX_TOASTS);
  assert.equal(list.at(-1).message, `エラー ${MAX_TOASTS + 1}`);
});

test('subscribeToasts / notifySuccess / notifyError / notifyWarning / removeToast が連動する', () => {
  clearToasts();
  const snapshots = [];
  const unsubscribe = subscribeToasts((items) => snapshots.push(items));
  const sId = notifySuccess('オーダーを保存しました');
  const eId = notifyError('保存に失敗しました');
  notifyWarning('他のユーザーが更新しました');
  assert.equal(snapshots.at(-1).length, 3);
  assert.deepEqual(snapshots.at(-1).map((t) => t.type), ['success', 'error', 'warning']);
  removeToast(sId);
  assert.equal(snapshots.at(-1).length, 2);
  assert.equal(dismissToast(snapshots.at(-1), eId).length, 1);
  unsubscribe();
  clearToasts();
});
