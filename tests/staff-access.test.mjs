import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeStaff, requiredRoleFor } from '../lib/staff-access.mjs';

function roster(rows = []) {
  const accounts = new Map(rows.map(row => [row.userId, row]));
  const db = { prepare(sql) {
    assert.match(sql, /FROM staff_accounts WHERE user_id = \?/);
    return { bind(id) { return { first: async () => accounts.get(id) ?? null }; } };
  } };
  return { db, accounts };
}

const viewer = { userId: 'viewer-1', email: 'viewer@example.test', displayName: 'Viewer' };
const editor = { userId: 'editor-1', email: 'editor@example.test', displayName: 'Editor' };
const admin = { userId: 'admin-1', email: 'admin@example.test', displayName: 'Admin' };

test('state and administration endpoints declare their required roles', () => {
  assert.equal(requiredRoleFor('state', 'GET'), 'viewer');
  assert.equal(requiredRoleFor('state', 'POST', 'order.create'), 'editor');
  assert.equal(requiredRoleFor('state', 'POST', 'order.update'), 'editor');
  for (const action of ['order.delete', 'session.delete']) {
    assert.equal(requiredRoleFor('state', 'POST', action), 'admin');
  }
  assert.equal(requiredRoleFor('staff', 'PUT'), 'admin');
  assert.equal(requiredRoleFor('audit', 'GET'), 'admin');
  assert.throws(() => requiredRoleFor('state', 'POST', 'unknown.action'));
});

test('anonymous, unregistered and stopped users are rejected on each request', async () => {
  const { db, accounts } = roster([{ userId: viewer.userId, role: 'viewer', active: 1 }]);
  assert.equal((await authorizeStaff(null, db, 'viewer')).status, 401);
  assert.equal((await authorizeStaff(editor, db, 'viewer')).status, 403);
  assert.equal((await authorizeStaff(viewer, db, 'viewer')).status, 200);
  accounts.set(viewer.userId, { userId: viewer.userId, role: 'viewer', active: 0 });
  assert.equal((await authorizeStaff(viewer, db, 'viewer')).status, 403);
});

test('viewer, editor and admin have separate read, save and delete permissions', async () => {
  const { db } = roster([
    { userId: viewer.userId, role: 'viewer', active: 1 },
    { userId: editor.userId, role: 'editor', active: 1 },
    { userId: admin.userId, role: 'admin', active: 1 },
  ]);
  for (const user of [viewer, editor, admin]) assert.equal((await authorizeStaff(user, db, 'viewer')).status, 200);
  assert.equal((await authorizeStaff(viewer, db, 'editor')).status, 403);
  assert.equal((await authorizeStaff(editor, db, 'editor')).status, 200);
  assert.equal((await authorizeStaff(editor, db, 'admin')).status, 403);
  assert.equal((await authorizeStaff(admin, db, 'admin')).status, 200);
});

test('two authorized users access the same shared order state', async () => {
  const { db } = roster([
    { userId: viewer.userId, role: 'viewer', active: 1 },
    { userId: editor.userId, role: 'editor', active: 1 },
  ]);
  const sharedState = { orders: [{ id: 'order-1', customerName: '共通のオーダー' }] };
  const read = async user => (await authorizeStaff(user, db, 'viewer')).status === 200 ? sharedState : null;
  assert.deepEqual(await read(viewer), await read(editor));
});
