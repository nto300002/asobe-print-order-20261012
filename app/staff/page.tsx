import { currentStaff } from '@/lib/staff-auth';
import StaffManager from './staff-manager';

export const dynamic = 'force-dynamic';

export default async function StaffPage() {
  const access = await currentStaff('staff', 'GET');
  if (access.response) return <main className="access-page"><div className="access-card"><h1>職員台帳</h1><p>管理権限が必要です。</p><a href="/">発注管理へ戻る</a></div></main>;
  return <StaffManager currentUserId={access.staff!.userId} />;
}
