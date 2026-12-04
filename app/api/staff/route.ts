import { staffAccessResponse } from '@/lib/staff-error.mjs';
import { env } from 'cloudflare:workers';
import { auditEntry, currentStaff, type StaffRole } from '@/lib/staff-auth';
import { validateWriteRequest } from '@/lib/write-request.mjs';

export const dynamic = 'force-dynamic';

async function GETHandler() {
  const access = await currentStaff('staff', 'GET');
  if (access.response) return access.response;
  const result = await env.DB!.prepare('SELECT user_id AS userId, email, display_name AS displayName, role, active, created_at AS createdAt, updated_at AS updatedAt FROM staff_accounts ORDER BY created_at, user_id').all();
  return Response.json({ staff: result.results }, { headers: { 'Cache-Control': 'no-store' } });
}

async function PUTHandler(request: Request) {
  const access = await currentStaff('staff', 'PUT');
  if (access.response) return access.response;
  const invalidRequest = validateWriteRequest(request);
  if (invalidRequest) return invalidRequest;
  const jsonNoStore = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid');
    body = parsed as Record<string, unknown>;
  } catch { return jsonNoStore({ error: '入力形式が正しくありません' }, 400); }
  const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
  const role = body.role;
  const active = body.active;
  if (!userId || userId.length > 200 || !['viewer', 'editor', 'admin'].includes(String(role)) || typeof active !== 'boolean') {
    return jsonNoStore({ error: '職員ID、ロール、利用状態を確認してください' }, 400);
  }
  if (userId === access.staff!.userId && (role !== 'admin' || !active)) {
    return jsonNoStore({ error: '自分の管理権限は停止できません' }, 400);
  }
  const email = typeof body.email === 'string' ? body.email.trim().slice(0, 254) : '';
  const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 100) : '';
  const now = new Date().toISOString();
  const db = env.DB!;
  const statements = [
    db.prepare(`INSERT INTO staff_accounts (user_id, email, display_name, role, active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET
      role = excluded.role, active = excluded.active, updated_at = excluded.updated_at`)
      .bind(userId, email, displayName, role as StaffRole, active ? 1 : 0, now, now),
    auditEntry(db, access.staff!, 'staff.permission', `staff:${userId}:${role}:${active ? 'active' : 'stopped'}`),
  ];
  if (!active) {
    statements.push(db.prepare('DELETE FROM app_sessions WHERE user_id = ?').bind(userId));
  }
  await db.batch(statements);
  return jsonNoStore({ ok: true });
}

export const GET = (...args: Parameters<typeof GETHandler>) => staffAccessResponse(() => GETHandler(...args));
export const PUT = (...args: Parameters<typeof PUTHandler>) => staffAccessResponse(() => PUTHandler(...args));
