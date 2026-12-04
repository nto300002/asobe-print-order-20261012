import { env } from 'cloudflare:workers';
import { applyAction, emptyState } from '../../../lib/actions.mjs';
import { includeCatalogBodies } from '../../../lib/estimate.mjs';
import { currentStaff } from '../../../lib/staff-auth';
import { requiredRoleFor } from '../../../lib/staff-access.mjs';
import { validateWriteRequest } from '../../../lib/write-request.mjs';
import { actionErrorResponse } from '../../../lib/action-errors.mjs';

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
  const access = await currentStaff('state', 'GET');
  if (access.response) return access.response;
  try {
    return json(await readState());
  } catch (error) {
    console.error('State read failed', error);
    return json({ error: 'データを読み込めませんでした' }, 500);
  }
}

const MAX_STATE_BODY_BYTES = 512 * 1024;
const ROLE_RANK = { viewer: 1, editor: 2, admin: 3 };

export async function POST(request) {
  const access = await currentStaff('state', 'GET');
  if (access.response) return access.response;
  const invalidRequest = validateWriteRequest(request);
  if (invalidRequest) return invalidRequest;

  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > MAX_STATE_BODY_BYTES) {
    return json({ error: 'リクエストサイズが大きすぎます' }, 413);
  }

  let payload;
  try {
    const rawText = await request.text();
    if (new TextEncoder().encode(rawText).byteLength > MAX_STATE_BODY_BYTES) {
      return json({ error: 'リクエストサイズが大きすぎます' }, 413);
    }
    payload = JSON.parse(rawText);
  } catch {
    return json({ error: 'JSONが正しくありません' }, 400);
  }
  let actionType;
  let requiredRole;
  try {
    actionType = payload?.action?.type;
    requiredRole = requiredRoleFor('state', 'POST', actionType);
  } catch {
    return json({ error: '操作が見つかりません' }, 400);
  }
  if ((ROLE_RANK[access.staff.role] || 0) < (ROLE_RANK[requiredRole] || 99)) {
    return json({ error: 'この操作は許可されていません' }, 403);
  }
  try {
    const current = await readState();
    if (payload.revision !== current.revision) return json({ error: '他の画面でデータが更新されました。読み直してください', code: 'CONFLICT', ...current }, 409);
    const next = applyAction(current.state, payload.action);
    await env.DB.prepare('INSERT OR IGNORE INTO app_state (id, revision, data) VALUES (1, 0, ?)')
      .bind(JSON.stringify(emptyState())).run();
    const target = String(payload.action.orderId || payload.action.order?.id || payload.action.sessionId || payload.action.id || 'settings').slice(0, 200);
    const db = env.DB;
    const [result] = await db.batch([
      db.prepare('UPDATE app_state SET revision = ?, data = ? WHERE id = 1 AND revision = ?')
        .bind(current.revision + 1, JSON.stringify(next), current.revision),
      db.prepare('INSERT INTO audit_logs (actor_user_id, occurred_at, action, target) SELECT ?, ?, ?, ? WHERE changes() > 0')
        .bind(access.staff.userId, new Date().toISOString(), actionType, target),
    ]);
    if (!result.meta?.changes) return json({ error: '他の画面でデータが更新されました。読み直してください', code: 'CONFLICT', ...(await readState()) }, 409);
    return json({ revision: current.revision + 1, state: next });
  } catch (error) {
    return actionErrorResponse(error);
  }
}
