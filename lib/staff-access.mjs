const levels = { viewer: 1, editor: 2, admin: 3 };
const editorActions = new Set([
  'estimate.settings.save', 'estimate.save', 'estimate.phase.start', 'estimate.phase.stop',
  'order.create', 'order.update', 'order.progress', 'session.start',
  'session.phase.start', 'session.phase.pause', 'session.phase.set',
  'session.assist.start', 'session.assist.stop', 'session.pause',
  'session.plate.set', 'session.resume', 'session.finish', 'session.complete',
  'record.create', 'session.review', 'session.update',
]);
const adminActions = new Set(['order.delete', 'session.delete']);

export function requiredRoleFor(resource, method, actionType) {
  if (resource === 'state' && method === 'GET') return 'viewer';
  if (resource === 'state' && method === 'POST') {
    if (adminActions.has(actionType)) return 'admin';
    if (editorActions.has(actionType)) return 'editor';
  }
  if (resource === 'staff' && ['GET', 'PUT'].includes(method)) return 'admin';
  if (resource === 'audit' && method === 'GET') return 'admin';
  if (resource === 'export' && method === 'GET') return 'admin';
  throw new Error(`No access policy for ${method} ${resource}${actionType ? ` ${actionType}` : ''}`);
}

export async function authorizeStaff(user, db, requiredRole) {
  if (!user) return { status: 401, account: null };
  const account = await db.prepare('SELECT user_id AS userId, role, active FROM staff_accounts WHERE user_id = ?')
    .bind(user.userId).first();
  if (!account || account.active !== 1 || !levels[account.role] || levels[account.role] < levels[requiredRole]) {
    return { status: 403, account: null };
  }
  return { status: 200, account: { ...account, email: user.email, displayName: user.displayName } };
}
