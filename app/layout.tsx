import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { env } from 'cloudflare:workers';
import { getAuthenticatedUser, appSessionPath, signOutPath } from './chatgpt-auth';
import { authorizeStaff } from '@/lib/staff-access.mjs';
import { bootstrapOwner } from '@/lib/staff-auth';
import { ToastHotbar } from './toast-hotbar.jsx';
import "./globals.css";

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: "プリントオーダー管理",
  description: "プリントオーダーの進捗・原価・制作実績を管理",
  icons: {
    icon: [{ url: "/favicon.svg?v=2", type: "image/svg+xml" }],
    shortcut: "/favicon.svg?v=2",
  },
};

function LogoutButton() {
  return (
    <form method="post" action={signOutPath()} style={{ display: 'inline', margin: 0 }}>
      <button
        type="submit"
        style={{
          background: 'transparent',
          border: 0,
          padding: 0,
          font: 'inherit',
          color: 'inherit',
          textDecoration: 'underline',
          cursor: 'pointer',
        }}
      >
        ログアウト
      </button>
    </form>
  );
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getAuthenticatedUser();
  if (!user) redirect(appSessionPath('/'));
  await bootstrapOwner(user);
  const access = await authorizeStaff(user, env.DB, 'viewer');
  if (access.status !== 200) {
    return (
      <html lang="ja">
        <body>
          <main className="access-page">
            <div className="access-card">
              <h1>利用許可が必要です</h1>
              <p>管理者にこのサイト利用者IDを伝え、職員台帳への登録を依頼してください。</p>
              <code>{user.userId}</code>
              <p>{user.displayName}</p>
              <LogoutButton />
            </div>
          </main>
        </body>
      </html>
    );
  }
  return (
    <html lang="ja">
      <body data-staff-role={access.account.role}>
        <div className="staff-session">
          <span>
            {user.displayName}（{access.account.role === 'admin' ? '管理' : access.account.role === 'editor' ? '編集' : '閲覧'}）
          </span>
          {access.account.role === 'admin' && <a href="/staff" data-tutorial="staff-link">職員台帳・操作記録</a>}
          <LogoutButton />
        </div>
        {children}
        <ToastHotbar />
        <script defer src="/idle-session.js" />
      </body>
    </html>
  );
}
