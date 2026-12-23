# TORISHU Manager Ver.1.2 Cloudflare 開発版

2026-12-15。承認前・本番未接続。既存のえんじ色／アイボリー／ゴールドの7画面を保ち、保存先をWorkers APIとD1へ置き換える開発版です。

**公開しないでください。** `main`、Ver.1.0のPages、既存Supabase、THUMB BATTLEは変更しません。`develop/cloudflare-v1.1`の`cloudflare/`に分離しています。実データ、CSV原本、認証情報は含みません。

## ローカル起動

Node.js 24とnpmが使える環境で、このディレクトリを開きます。

```sh
npm install
npm run build
npm run db:local
npm run seed:local
npm run dev
```

`http://127.0.0.1:4183/`を開きます。検証専用の5つのログインボタンは**架空ユーザー**です。初期化済みDBへのseed再実行は一意制約で拒否し、既存データを削除しません。マイグレーションはWranglerが適用履歴を管理します。`--remote`は使用しません。

Wranglerを入手できない環境では `npm run dev:compat` により `http://127.0.0.1:4182/`で動かせます。こちらはNodeのSQLiteによる互換プレビューであり、Cloudflareのworkerdではありません。互換DBとWranglerのローカルD1は別ファイルです。

今回のWindows実行環境ではnpmレジストリへの通信制限があり、Wranglerをインストールできませんでした。SQLite互換プレビューを実操作し、GitHub Actions上でも**クラウドへのデプロイを行わず、Miniflare/workerdのローカルD1実行**を検証しています。両者を混同しません。

## 構成

|場所|内容|
|---|---|
|public|既存UI、APIリポジトリ、差分更新、暗号化した未保存入力退避|
|worker|本番入口、管理型JWT検証、店舗・権限検証付きAPI|
|migrations|SQLite/D1マイグレーション。PostgreSQL版は既存ブランチに保全|
|local|loopback限定テスト認証と架空データ、Node SQLite互換サーバー|
|tests|権限、店舗分離、CAS、再送、復元、差分更新、実workerdテスト|
|scripts/capacity.mjs|26テーブルと全インデックスで架空の1年分を作る容量試算|
|docs|設計・制約・認証比較・設定手順・検証報告|

本番の`worker/index.mjs`はテスト認証モジュールを参照しません。ビルド時に本番バンドルへ検証用ヘッダーや架空認証が混入していないことを検査します。本番設定は`unconfigured`で認証を拒否し、D1 IDも承認待ちの無効なプレースホルダーです。自動デプロイはありません。

## 検証

```sh
npm test
npm run test:cloudflare
npm run capacity
```

CIは開発ブランチだけを対象とし、Cloudflareのアカウント、APIトークン、Secretsを使用しません。公開リポジトリの標準Linuxランナーを使い、有料ランナーは指定しません。

依存パッケージのトップレベルの版を固定しています。承認前に`npm audit`と、実際のログインサービス・Workers FreeのCPU時間・無料枠での負荷を改めて確認してください。詳細は[設計と設定手順](docs/architecture.md)と[開発報告](docs/development-report.md)に記載します。

## 後続版の運営仕様（設計のみ）

2026-12-17の[追加設計・改訂ロードマップ](docs/operations-roadmap-20261217.md)を参照してください。管理対象の独立設定、日報数量、人件費の日別集計、廃棄評価額の履歴固定を定義しています。今回の画面・API・マイグレーションの実装ではありません。Ver.1.1の実認証後の重要検証を優先します。設計専用ブランチをデプロイ元へ追加しません。上記の初期接続説明は開発開始時点の記録であり、現状はstaging-setup.mdと追加設計の確認状況を参照してください。

## Ver.1.2 商品マスタ一括登録

[実装仕様・DB変更・未確認事項・復旧手順](docs/v1.2-catalog.md)。専用ブランチ develop/cloudflare-v1.2 で開発し、検証環境の変更は別途承認が必要です。CIは架空Excelのみ使用しデプロイしません。

## ローカル性能最適化（2026-12-23）

認証の限定importと日報明細の一括取得を追加しました。[変更内容・前後比較・測定限界](docs/local-optimization-20261223.md)を参照してください。認証キャッシュ、JSON正規化、5件分割、0004、UIは変更していません。検証環境へは未反映です。追加のsnapshot回帰テストはnpm testに含まれます。
