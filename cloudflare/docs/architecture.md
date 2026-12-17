> 更新案（2026-12-17）：後続版の店舗運営仕様とロードマップは[追加設計](operations-roadmap-20261217.md)を参照してください。以下の認証比較・初期接続説明には12月15日時点の履歴が含まれます。検証環境の接続記録は[staging-setup.md](staging-setup.md)、未確認事項は追加設計の末尾に整理しています。

# Cloudflare Ver.1.1 設計・接続手順

## 採用構成と分離

Workers + Static Assets + 専用D1 + 管理型認証。初期段階ではDO、R2、Supabase、Geminiを使用しません。フロントとAPIを同じWorkers URLに置き、CORS許可を広げません。THUMB BATTLEとはWorker名、D1、認証プロジェクト、設定を分離します。アカウントのWorkersリクエスト枠は共有であり、完全な利用枠隔離ではありません。

## 認証比較（2026-12-15公式情報）

|サービス|無料枠・条件|登録制限・Workers連携|判断|
|---|---|---|---|
|Firebase Authentication|Sparkは支払情報不要。Identity PlatformのSparkは主要プロバイダー3,000 DAU。メール／パスワード利用。電話/SMSは採用しない|管理画面でユーザー作成。User actionsで利用者の作成・削除を無効化。IDトークンのRS256署名、issuer、audience、有効期限、subjectをAPIで検証|第一候補。独自ドメイン購入や別のSMTP契約を前提としない。実アカウント・設定の確認は承認後|
|Auth0 Free|25,000 MAU、登録時カード不要。標準auth0.comドメインを使用|Database connectionのDisable Sign Ups。管理者が作成。公式SPA SDKのPKCEとJWKS検証を準備|第二候補。標準メール送信はテスト専用で、本番には別のメール送信元が必要。無料で本番メールが完結するとは断言しない|
|Clerk Hobby|カード不要、50,000 MRU。MAUとは定義が異なる|招待・登録制限、JWT検証に対応|本番には所有ドメインとDNS設定が必要なため今回の条件に適さない|
|Cloudflare Access Free|50ユーザー。公式導入資料ではFreeでもpayment details入力が必要|許可メールのOTPとAccess JWTを検証可能|カード登録不要を優先して今回は見送り。登録画面の現行条件の最終確認は未実施|

公式情報：

- https://firebase.google.com/docs/projects/billing/firebase-pricing-plans
- https://firebase.google.com/docs/auth
- https://firebase.google.com/docs/auth/users#user_self-service
- https://firebase.google.com/docs/auth/admin/verify-id-tokens
- https://firebase.google.com/docs/reference/rest/auth#section-sign-in-email-password
- https://docs.cloud.google.com/identity-platform/docs/reference/rest/v2/Config
- https://auth0.com/faq
- https://support.auth0.com/center/s/article/Disable-Signups-at-Connection-Level
- https://support.auth0.com/center/s/article/Emails-to-Gmail-from-Auth0-never-arrive
- https://clerk.com/pricing
- https://clerk.com/docs/guides/development/deployment/production
- https://cf-assets.www.cloudflare.com/slt3lc6tev37/7oEleWnoR1ggS7GfMUb3oO/bc05cd36279b0e4bc5fcc942f2a3264e/Cloudflare-security-guide-for-small-and-medium-enterprises.pdf

管理型サービスの契約・アカウント・プロジェクトは作成していません。Firebase RESTによるログインと署名検証アダプター、Auth0公式SDKによるログインと署名検証アダプターを用意しましたが、実サービスでのログインは未検証です。パスワードは認証サービスだけに送信し、Workers/D1では受け取りません。ユーザーを自動登録せず、検証済みissuer+subjectが事前登録されたD1ユーザーだけを受け付けます。

32バイト乱数のアプリセッションを発行し、D1にはSHA-256だけを保存します。1時間固定期限、HttpOnly、SameSite=Strict、本番HTTPSではSecure。すべてのAPIでユーザーの有効状態と最新の店舗所属を確認します。JWT、リフレッシュトークン、パスワードはlocalStorageに保存しません。ローカル認証は別入口・loopback・明示フラグの三条件で限定します。

外部認証サービスでアカウントだけを無効化しても、発行済みアプリセッションは最大1時間残る制限があります。退職・紛失時はD1の所属／ユーザー無効化と外部サービス無効化を両方行います。即時失効Webhook連携は後続課題です。

共有端末は端末ごとの専用管理型アカウントを用意し、device権限と許可作業場所を紐付けます。管理者がログインを管理し、管理者の個人セッションを残しません。端末ロックと紛失時の無効化を前提とし、共通の埋め込みパスワード、無認証QR、独自PIN認証は作りません。個人の作業者名が必要になった場合は作業者の追加確認を後続版で設計します。

## 26テーブル

|群|テーブル|目的|
|---|---|---|
|組織・権限|stores, app_users, store_members, workstations, store_settings|店舗、外部ID、所属ロール、端末の作業場所、設定|
|マスタ|products, product_prices, product_costs, materials, material_costs|商品と原材料。価格・原価を分離|
|日報|daily_reports, report_items, handover_notices|日付一意、商品ID参照、財務を含まない申し送り用の別テーブル|
|外部データ|import_batches, sales_daily, sales_payments, product_sales, labor_entries, external_item_mappings|原本を保存せず、取得状態・集計値・訂正取込・商品対応を管理|
|現場記録|preparation_events, waste_events|登録ごとのUUID、作業場所、単位、原記録への参照、訂正／取消の追加記録|
|整合性・運用|request_receipts, audit_events, mutation_guards, app_sessions, change_events|再送排除、操作履歴、トランザクション内検証、セッション、差分配信|

13テーブルから増やした理由は、財務情報の分離、日報明細の正規化、外部集計と現場記録の分離、安全な再送・セッション・差分配信の実現です。すべての業務行をstore_idで区別し、複合外部キーにより他店舗の商品・作業場所を参照できません。

PostgreSQLのUUID／timestamptz／JSONB／boolean／RLSを、TEXT UUID、UTCミリ秒INTEGER、JSON検証付きTEXT、0/1 CHECK、API側ポリシーへ移行しました。営業日はAsia/TokyoのYYYY-MM-DDで保存し、端末のタイムゾーンでは変えません。金額は円の整数、重量はREALですが単位ごとに集計します。金額や取得件数が未取得の場合はNULL・missing・記録なしを扱い、ゼロと区別します。

販売数量、返品数量、無料提供数量、売上金額は別の列です。CSV原本や従業員氏名を人件費テーブルに重複保存しません。商品名はマスタを参照するため、過去画面も現在の商品名になります。商品名の版管理、レシピ、仕込み品と販売商品の多対多対応は後続版で別テーブルとして追加します。

prep/wasteの訂正は原記録を削除せず、kindとoriginal_idを持つ追加イベントとして保存する設計です。今回、専用入力APIは公開しません。専用画面、取消後の有効数量計算、商品紐付け期間の重複検証、CSV再取込の置換処理、財務自動集計は後続版の実装です。

## APIと権限

|API|owner|manager|staff/device|
|---|---|---|---|
|config / session|ログイン前の最小設定・認証|同左|同左|
|me / stores / logout|自身のみ|自身のみ|自身のみ|
|stores/:id/revision|所属店舗|所属店舗|所属店舗。財務値なし|
|snapshot / delta|日報・商品・設定|所属日報・売上。原価は許可時のみ|403|
|products / notices|所属店舗|所属店舗|商品属性と業務申し送りのみ。価格・原価を返さない|
|changes|日報・商品・設定|日報のみ|403|
|costs / labor|許可|管理者が明示した範囲|403|
|members / backup / restore-preview / restore / metrics|管理者のみ|403|403|

利益APIはまだ実装せず、許可フラグを保存する設計までです。一般スタッフの自己履歴と現場登録APIは改訂ロードマップのVer.1.4/1.5で追加する設計です。

変更APIは期待するrevisionを必須とし、D1のbatch内で所属・セッション・版番号を再確認します。同時編集の後着は409。店舗全体を固定ロックせず、異なる日報は同時保存できます。要求UUID＋本文ハッシュの一意制約により再送は同じ結果を返し、同じIDの異なる内容は拒否します。同日登録は店舗＋営業日で一意です。

最後の管理者の降格・無効化・削除、および最後の管理者ユーザーの無効化はDBトリガーでも拒否します。権限管理APIはownerだけが呼び出せます。SQLパラメーターをバインドし、バックアップのテーブル・列は固定許可リストと一致を検証します。Origin、サイズ、型、日付、数量、金額、提出時の整合性を確認します。

## 更新・未保存入力

表示中30秒ごとに店舗版番号を確認し、変更時は差分APIで更新・削除された日報と商品を取得します。非表示時はタイマーを止め、復帰時に即時確認。取得重複を防ぎ、通信失敗時は最大5分まで間隔を延長します。差分が大きい場合や復元後はページ分割した全件取得に切り替えます。

保存直後は即時再取得します。未保存入力や開いているダイアログは自動更新で置き換えません。IndexedDBへユーザー・店舗単位でAES-GCM暗号化した入力を退避し、再読み込み後に確認して復旧できます。復旧時は編集開始時のrevisionを引き継ぐため、別端末の更新を黙って上書きしません。明示ログアウト・保存・破棄後に退避を削除します。失効による強制終了時は復旧用の暗号文を残し、画面とメモリを閉じます。

この暗号化はXSSや共有OSアカウントの侵害への完全な防御ではありません。同一ブラウザプロファイル内に非抽出CryptoKeyを保存します。端末のストレージ消去、プライベートブラウズ終了、入力直後の書き込み完了前の強制終了は復旧できない場合があります。業務入力の退避は端末内にしかなく、別端末には移りません。

## バックアップ・復元

小規模データはowner画面から非公開JSONをダウンロードできます。17業務テーブルが対象で、認証・所属・セッション・監査履歴はJSONによる上書き対象から除外します。形式版、店舗、チェックサム、列、型、日付、日報の意味を検証し、確認後に同一店舗の対象テーブルをbatchで原子的に復元します。現在の店舗版番号が変わっていれば拒否します。チェックサムは破損検出であり、電子署名ではありません。

画面の復元上限は2MB・20,000行。画面バックアップもこの範囲に制限し、大きい場合はSQLエクスポートへ案内します。容量の大きい業務DBの完全バックアップ、監査・所属を含む復旧には管理者によるD1 SQLエクスポートかTime Travelを使用します。ファイルは公開GitHubへ保存しません。端末のアクセス制限された場所または暗号化保管庫で保管し、共有端末のDownloadsに残しません。

承認後の管理者作業例（今回は実行しません）：

```sh
npx wrangler d1 export torishu-manager-dev --remote --output private-backup.sql
npx wrangler d1 time-travel info torishu-manager-dev --timestamp 2026-12-15T01:00:00Z
```

FreeのTime Travelは過去7日。DB全体が戻るため、一店舗だけの巻き戻しとは異なります。復元前に別途最新バックアップ、対象時刻・DBの確認、書込みの停止、バックアップの別検証DBでの検証を行い、改めて承認を受けます。復元後は全セッションを失効させ、マイグレーション版を確認します。SQL取込は空DBへの復旧が基本で、既存DBへの盲目的追記は禁止します。定期バックアップは将来の非公開保存先と保持方針を決めて追加します。

## Ver.1.0からの移行

元JSONのダウンロード→サンプル除外と参照整合性のプレビュー→利用者の確認→未登録の実データだけ追加。元localStorageは削除しません。同じ移行内容のハッシュはimport_batchesに保存し、再実行を排除します。商品ID・コード・営業日の競合は上書きせず拒否します。店舗設定は移行で上書きせず、接続先の設定を維持します。

1回の変更要求は2MB、各配列100件、内部SQL35文・版番号条件90パラメーター以内です。大きい移行を部分的に適用せず拒否します。大規模データの自動分割・再開UIは未実装です。元データは失われません。

## 承認後の接続手順

1. Firebase専用プロジェクト「torishu-manager」をSparkで作成する承認を得ます。Google Analytics、Blaze、支払情報、SMSは不要です。既存プロジェクトを使い回しません。
2. Authentication→Sign-in methodでメール／パスワードのみ有効化。Settings→User actionsで利用者によるアカウント作成・削除を禁止します。設定が表示されない場合はIdentity PlatformのSparkでの有効化条件を確認し、課金／カードの要求があれば中止します。
3. Users→Add userで管理者が登録します。UIDを控え、管理者専用のセットアップSQLでD1 app_users（issuer、subject）とstore_membersに対応付けます。メールの表示名を不用意に公開しません。初期管理者の登録は別途承認のうえ行います。
4. TORISHU専用D1「torishu-manager-dev」と専用Worker作成の承認を得ます。Free、選択アカウント、既存THUMBの利用量を再確認し、TORISHUだけを作成します。今回のplaceholder IDを専用D1 IDへ置き換えます。
5. 本番用varsはAUTH_PROVIDER=firebase、FIREBASE_PROJECT_ID、FIREBASE_API_KEY（公開クライアント設定）です。秘密鍵やService Account JSONは置きません。認証用の無料枠条件、メール配信、登録拒否の実動作を確認します。Auth0を選ぶ場合はAUTH_ISSUER、AUTH_AUDIENCE、AUTH_CLIENT_IDと許可Callback/Logout/Originsを設定し、本番メール送信元を別途確認します。
6. `worker/index.mjs`とproduction用設定だけを使い、テスト認証混入検査を通します。ローカルと別の承認済み専用検証環境で、実ログイン、権限、失効、CPU時間、容量・負荷を検証します。
7. 上記結果と費用0円を確認した後に、mainと公開版への反映を改めて承認いただきます。現在はどちらも行いません。

APIの過剰操作制限を追加しました。認証前の接続元ごと2,000単位/分（ログインは10単位）、認証後の利用者ごと300単位/分を仮設定します。保護bindingが未設定の場合は503、制限到達時は429で拒否します。TORISHU専用のキー接頭辞とnamespace_idを使用する設計で、既存Workerを変更しません。namespace_idの未使用とFreeでの設定可否は承認後に確認します。Cloudflare拠点ごとの近似制限で、拒否リクエストもWorkersリクエスト枠には算入されるため、アカウント全体の枠を完全に守る仕組みではありません。公式仕様：https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

本番公開前の残課題：上記制限の実アカウントFreeでの検証、外部認証の退職・端末紛失時の即時失効運用、共有端末の実機確認、長期バックアップの復元訓練。認証プロバイダーの不正ログイン対策だけでAPIへの大量アクセスまで防げるとは扱いません。

0003マイグレーションでは、最後の管理者の判定から無効ユーザーを除外します。ログアウトの通信失敗時は画面を閉じ、保留フラグを保存し、次回起動時もサーバーで失効を確認するまで店舗を開きません。ブラウザ保存自体が利用できない状況で通信も失敗する場合は再起動後の保留を保証できないため、共有端末をロックして通信復帰後にログアウト完了を確認します。
