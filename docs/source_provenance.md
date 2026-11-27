# ソースの由来

- 対象: プリントオーダー
- 公開範囲: Public
- 本番データ、画像原本、クラウド設定は含めない

## 現行Sitesソースとの照合（2026年11月27日）

- Sites URL: https://asobe-print-order-20261012.hherocl278.chatgpt.site/
- 現行公開版: v65、Sitesソースコミット `c1d72b8278e4c66083e9d0c00fef6a816ebbab4c`
- 比較対象のGitHub `main`: `7069f67c095ef75d4e48b7a05d5ac558a68f938e`
- 結果: 現行SiteとGitHubの追跡ファイルは、生成物`tsconfig.tsbuildinfo`を除いて同一。
- 照合方法: Sitesソースリポジトリの公開版と同一コミットを取得し、両リポジトリの追跡ファイル一覧と各ファイルのSHA-256を比較。
- 出力機能のソースは現行公開版と一致する。Siteのビルド成果物や本番DB・R2の内容をGitHubへ複製したことは意味しない。
