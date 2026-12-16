# 検証環境の接続手順

この手順は develop/cloudflare-v1.1 の検証環境専用です。main、GitHub Pages、THUMB BATTLE、本番リソースは変更しません。

- Worker: torishu-manager-staging
- D1: torishu-manager-staging-db
- Firebase: torishu-manager / Spark
- Wrangler: wrangler.staging.jsonc

Cloudflare Workers Buildsで既存リポジトリ torishu-manager を選択し、デプロイ対象ブランチを develop/cloudflare-v1.1、ルートを cloudflare に限定します。ビルドコマンドは npm ci && npm run build、デプロイコマンドは npx wrangler deploy --config wrangler.staging.jsonc です。その他ブランチの自動ビルドは無効にしてください。Cloudflare UI上の「本番ブランチ」はこの検証Workerのデプロイ元を指し、アプリの本番公開の承認を意味しません。

FIREBASE_API_KEY はCloudflare側で設定し、ソースへ登録しません。管理者SDKの秘密鍵やService Account JSONをGitHubへ登録しないでください。検証用認証ヘッダーは公開Workerで受け付けません。D1のアプリユーザーと店舗所属を登録していないFirebaseユーザーは拒否されます。

D1の0001～0003は管理コンソールから1文ずつ適用済みです。26アプリテーブル、7明示インデックス、4保護トリガー、外部キーチェックを確認し、Wrangler互換のd1_migrationsに3ファイル名を記録しました。再適用前に必ず履歴とスキーマを確認してください。

Time Travelは7日の復元ウィンドウを確認し、架空店舗1件の登録前ブックマークへ復元しました。復元後は架空店舗0件、履歴3件、アプリテーブル26件でした。これはDB復元の確認であり、APIバックアップ・復元や実認証の検証完了を示すものではありません。
