import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "プリントオーダー管理",
  description: "プリントオーダーの進捗・原価・制作実績を管理",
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
