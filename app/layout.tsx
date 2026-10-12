import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "プリントオーダー管理",
  description: "プリントオーダーの進捗・原価・制作実績を管理",
  icons: {
    icon: [{ url: "/favicon.svg?v=2", type: "image/svg+xml" }],
    shortcut: "/favicon.svg?v=2",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
