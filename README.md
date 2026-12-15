# TORISHU Manager Ver.1.1 接続準備版

2026-12-15 / 1.1.0-dev.1 / 開発ブランチ develop/v1.1

Ver.1.0のデザインと日報機能を維持し、Supabase Auth・店舗別権限・クラウド保存・移行の接続部分を実装しました。**本番利用可能な完成版ではありません。** 無料組織の2プロジェクト上限で専用DBを作成できず、SQLの実行・実Auth/RLS検証は未実施です。main・公開Pages・他プロジェクトは変更していません。

## 確認

Node.js 24で、追加パッケージなしに実行できます。

```powershell
node server.mjs
```

http://127.0.0.1:4181/ は接続設定・ログイン画面です。http://127.0.0.1:4181/demo.html は架空データのメモリ内デモです。デモはAuth/RLSや永続保存を再現しません。?role=manager / staff / device で表示確認ができます。

```powershell
node build-cloud.mjs
node --test core.test.mjs tests/cloud.test.mjs
```

## 構成

- entry.js / cloud-client.js：ログイン、招待、店舗選択、メモリ内セッション
- repository.js：保存、楽観ロック、同一要求の再試行、移行計画
- app.js / style.css：既存7画面。build-cloud.mjsでlegacy-v1-app.jsから生成
- admin-users.ts：サーバー側の管理者限定招待処理。未デプロイ
- db/foundation.sql：13テーブル・RLS・RPCのマイグレーション原稿。未適用
- db/bootstrap.sql：専用空DBの初期化原稿
- db/rls-tests.sql：使い捨て検証DB向けテスト。未実行
- docs/：設計・設定・検証結果・CSV調査

実CSV・個人情報・秘密キーは含めません。config.jsは未設定です。公開キーのみ設定可能で、Service RoleはEdge Function環境変数以外に設定しません。

## 制限

ログイン状態をブラウザストレージに保存しないため、再読込で再ログインが必要です。未保存入力はメモリ内に保持し、画面移動・終了時に警告しますが、クラッシュ後の復元はできません。保存済みデータの端末間共有には専用Supabaseへの接続が必要です。接続・移行・本番反映の順序はdocs/SETUP_V11.mdを確認してください。
