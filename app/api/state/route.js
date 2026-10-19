import { env } from 'cloudflare:workers';
import { applyAction, emptyState } from '../../../lib/actions.mjs';
import { includeCatalogBodies } from '../../../lib/estimate.mjs';

export const dynamic = 'force-dynamic';

const json = (body, status = 200) => Response.json(body, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

async function readState() {
  const row = await env.DB.prepare('SELECT revision, data FROM app_state WHERE id = 1').first();
  const state = row ? JSON.parse(row.data) : emptyState();
  state.estimateSettings = includeCatalogBodies(state.estimateSettings);
  return { revision: row ? Number(row.revision) : 0, state };
}

export async function GET() {
  try {
    return json(await readState());
  } catch (error) {
    return json({ error: 'データを読み込めませんでした', detail: String(error) }, 500);
  }
}

export async function POST(request) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    return json({ error: 'JSON形式で送信してください' }, 415);
  }
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: '送信元が一致しません' }, 403);

  let payload;
  try {
    payload = await request.json();
  } catch {
    return json({ error: 'JSONが正しくありません' }, 400);
  }
  try {
    const current = await readState();
    if (payload.revision !== current.revision) return json({ error: '他の画面でデータが更新されました。読み直してください', code: 'CONFLICT', ...current }, 409);
    const next = applyAction(current.state, payload.action);
    await env.DB.prepare('INSERT OR IGNORE INTO app_state (id, revision, data) VALUES (1, 0, ?)')
      .bind(JSON.stringify(emptyState())).run();
    const result = await env.DB.prepare('UPDATE app_state SET revision = ?, data = ? WHERE id = 1 AND revision = ?')
      .bind(current.revision + 1, JSON.stringify(next), current.revision).run();
    if (!result.meta?.changes) return json({ error: '他の画面でデータが更新されました。読み直してください', code: 'CONFLICT', ...(await readState()) }, 409);
    return json({ revision: current.revision + 1, state: next });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : '保存に失敗しました' }, 400);
  }
}
