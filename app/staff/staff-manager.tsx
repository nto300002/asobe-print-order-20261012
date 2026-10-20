'use client';

import { useCallback, useEffect, useState } from 'react';

type Staff = { userId: string; email: string; displayName: string; role: 'viewer' | 'editor' | 'admin'; active: number };
type Audit = { id: number; actorUserId: string; occurredAt: string; action: string; target: string };

export default function StaffManager({ currentUserId }: { currentUserId: string }) {
  const [staff, setStaff] = useState<Staff[]>([]);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [userId, setUserId] = useState('');
  const [role, setRole] = useState<Staff['role']>('viewer');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    const [staffResponse, auditResponse] = await Promise.all([fetch('/api/staff', { cache: 'no-store' }), fetch('/api/audit', { cache: 'no-store' })]);
    if (!staffResponse.ok || !auditResponse.ok) throw new Error('台帳を読み込めませんでした');
    setStaff(((await staffResponse.json()) as { staff: Staff[] }).staff);
    setAudit(((await auditResponse.json()) as { entries: Audit[] }).entries);
  }, []);
  useEffect(() => { void load().catch(error => setMessage(String(error))); }, [load]);
  const update = async (row: Pick<Staff, 'userId' | 'role'> & { active: boolean }) => {
    setMessage('');
    try {
      const response = await fetch('/api/staff', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(row) });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || '保存に失敗しました');
      await load();
      setMessage('職員台帳を更新しました');
    } catch (error) { setMessage(error instanceof Error ? error.message : '保存に失敗しました'); }
  };
  return <main className="access-page"><div className="access-card staff-admin"><p><a href="/">← 発注管理へ</a></p><h1>職員台帳</h1><p>職員は一度サインインして表示されたサイト利用者IDを管理者に伝えてください。権限変更は次のAPI要求から有効です。</p>
    {message && <p role="status">{message}</p>}
    <form onSubmit={event => { event.preventDefault(); if (userId.trim()) void update({ userId: userId.trim(), role, active: true }).then(() => setUserId('')); }}>
      <label>サイト利用者ID <input value={userId} onChange={event => setUserId(event.target.value)} required maxLength={200} /></label>
      <label>権限 <select value={role} onChange={event => setRole(event.target.value as Staff['role'])}><option value="viewer">閲覧</option><option value="editor">編集</option><option value="admin">管理</option></select></label>
      <button type="submit">職員を登録</button>
    </form>
    <h2>登録済み職員</h2><div className="staff-list">{staff.map(row => <div className="staff-row" key={row.userId}><div><strong>{row.displayName || row.email || row.userId}</strong><small>{row.userId}</small></div><select aria-label={`${row.userId}の権限`} value={row.role} disabled={row.userId === currentUserId} onChange={event => void update({ userId: row.userId, role: event.target.value as Staff['role'], active: !!row.active })}><option value="viewer">閲覧</option><option value="editor">編集</option><option value="admin">管理</option></select><button disabled={row.userId === currentUserId} onClick={() => void update({ userId: row.userId, role: row.role, active: !row.active })}>{row.active ? '停止' : '再開'}</button></div>)}</div>
    <h2>操作記録</h2><div className="staff-audit">{audit.map(entry => <div key={entry.id}><time>{entry.occurredAt}</time>　{entry.actorUserId}　{entry.action}　{entry.target}</div>)}</div>
  </div></main>;
}
