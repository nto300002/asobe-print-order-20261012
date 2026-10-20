import test from 'node:test';
import assert from 'node:assert/strict';
import { readApiResponse, networkError } from '../lib/client-api-error.mjs';

test('HTML error pages and network failures are reported in Japanese', async () => {
  await assert.rejects(readApiResponse(new Response('<html>error</html>', { status: 500 }), '読み込み'), /サーバーで問題が発生/);
  assert.match(networkError(new TypeError('Failed to fetch'), '保存'), /通信できませんでした/);
  assert.match(networkError(new DOMException('timed out', 'TimeoutError'), '保存'), /時間内に完了しませんでした/);
});
