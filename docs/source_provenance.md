# ソースの由来

- 対象: プリントオーダー
- 公開範囲: Public
- 本番データ、画像原本、クラウド設定は含めない

## 現行Sitesソースとの照合（2026年11月27日）

- Sites URL: https://asobe-print-order-20261012.hherocl278.chatgpt.site/
- 当時の公開版: v65、Sitesソースコミット `c1d72b8278e4c66083e9d0c00fef6a816ebbab4c`
- 比較対象のGitHub `main`: `7069f67c095ef75d4e48b7a05d5ac558a68f938e`
- 結果: 現行SiteとGitHubの追跡ファイルは、生成物`tsconfig.tsbuildinfo`を除いて同一。
- 照合方法: Sitesソースリポジトリの公開版と同一コミットを取得し、両リポジトリの追跡ファイル一覧と各ファイルのSHA-256を比較。
- 出力機能のソースは当時の公開版と一致した。Siteのビルド成果物や本番DB・R2の内容をGitHubへ複製したことは意味しない。

## ダウンロード用JSON許可リストの修正（2026年11月28日）

- Sites公開版: v66、ソースコミット `a5c5cb1561300b3760d63c455085d2bfb260136e`
- `sessions[].phaseTimers.press` が現行アプリの保存対象なのに、出力ポリシーが `print` だけを許可していたため、管理者の全件ダウンロードが停止した。
- 注文と作業記録の工程タイマー `adjustment`・`print`・`press` を版2の許可リストに追加し、保存済みの設定項目 `basicFieldOrder` も追加した。未知のキーは引き続き拒否する。
- 回帰テスト、全88件のテスト、型検査とビルドを通し、管理者画面でZIP取得の完了表示を確認した。本番レコードの値はGitHubに含めない。
