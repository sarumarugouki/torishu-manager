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

## 接続作業の確認記録（2026-12-16）

Firebaseのメール・パスワード認証を有効化し、一般公開のユーザー作成・自己削除を無効化、メール列挙保護を有効化しました。実スタッフのアカウントは登録していません。

ビルド専用トークンの自動作成後、権限を対象アカウントの Workers Scripts: Edit と Account Settings: Read の2項目へ縮小し、有効期限を2026-12-23に設定しました。Account Settings: Readを除くとビルド画面でトークンを選択できませんでした。現時点のトークンはアカウント内Workersへの権限があるため、個別Workerへの限定・一時トークンの無効化は残件です。THUMB BATTLE用トークンは利用・変更していません。

FIREBASE_API_KEYは検証Workerの暗号化された実行時設定へ登録済みです。ビルド時の環境変数やGitHubソースへ登録しません。署名検証に加え、セッション作成時にFirebase RESTのaccounts:lookupで削除・無効化・失効状態を確認します。作成済みのアプリセッションは最大1時間のため、即時停止にはD1側のapp_users.activeを無効化してください。各APIはD1側の有効状態と店舗所属・権限を検証します。

コミット5e30dc7319419d5b8d031714bae24f88b814a312のCI成功を確認しました。クラウド実認証・4権限・複数端末・APIバックアップ復元は、この記録時点では未確認です。
