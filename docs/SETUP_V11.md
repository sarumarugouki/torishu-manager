# 専用Supabase接続の準備手順

## 現在の停止理由

2026-12-15、指定組織sarumaru.goukiで無料作成を試みましたが、既存2プロジェクトによる無料枠上限で拒否されました。新規プロジェクトは作成されていません。既存のSocial Growth Studio/LUNAを停止・削除・変更していません。課金も行っていません。

有料化せず進めるには、組織所有者が不要プロジェクトの有無と無料枠の条件を確認し、安全に空きを確保できるか判断する必要があります。別組織を作るだけでは無料上限の回避になりません。既存稼働プロジェクトの停止・削除をこの手順の一部として実施しないでください。空きを確保できない間はローカルデモとコードレビューを利用します。

## 空きが確保できた後の操作

1. Supabaseにログインし、組織sarumaru.goukiを選択します。
2. New projectで名前torishu-manager、Tokyo(ap-northeast-1)、無料プランを選びます。有料表示や見積料金が出た場合は作成を中止します。DBパスワードは画面共有・チャット・GitHubに貼らず管理します。
3. 作成後、画面上部のプロジェクト名とProject SettingsのReference IDを照合し、既存2プロジェクトと異なることを確認します。
4. AuthenticationのSign In / Providers設定でメール・パスワードを有効化し、Allow new users to sign upを無効にします。匿名ログインも有効にしません。URL ConfigurationのSite URLとRedirect URLsには承認済み検証先のinvite.htmlだけを登録します。
5. 先に専用検証DBまたはローカルSupabaseで下記SQL・RLSテストを実行し、不具合を解消します。未検証のまま営業データを移行しません。

## マイグレーション

公式Supabase CLIを導入し、対応コマンドの--helpを確認します。この環境ではCLIが利用できなかったため、タイムスタンプ付き移行ファイルは未生成です。

```powershell
supabase init
node make-migration.mjs
```

make-migration.mjsは実際の `supabase migration new torishu_v11_foundation` が生成したファイルにdb/foundation.sqlをコピーします。生成物を差分レビューし、Gitで管理します。接続先refを再確認してからCLIのlink・db pushを実施します。既存2プロジェクトへの適用は禁止です。検証DBではdb/rls-tests.sqlも実行します（テスト専用ユーザーをトランザクションで作成しROLLBACK）。SQL原稿はまだ実行・構文検証されていません。

## 初期管理者と接続

1. 専用プロジェクトのAuthentication → Users → Invite userで初期管理者を招待します。本人が招待メールからパスワードを設定します。
2. UsersでそのユーザーのUIDをコピーし、db/bootstrap.sqlのゼロUUIDをUIDに置き換えた作業用ファイルを作ります。専用空DBで一度だけ実行します。初期営業時間11:00–20:00、水曜定休、日間目標150,000円は仮設定です。
3. config.jsに専用Project URL・Project Reference・publishable keyを設定します。秘密のservice_role / sb_secretキーは絶対に入力しません。旧anon JWTを使う場合もrole=anonを確認します。
4. config.jsのprojectRefとURLが同じ専用プロジェクトを指すことを確認します。認証情報やDBパスワードはコミットしません。
5. admin-users.tsをsupabase/functions/admin-users/index.tsに配置します。Edge SecretsにSUPABASE_URL、SUPABASE_ANON_KEY、SUPABASE_SERVICE_ROLE_KEY、APP_ORIGIN、APP_URLを設定します。APP_ORIGINは例https://検証ホスト、APP_URLは例https://検証ホスト/torishu-manager。パスを含むAPP_URLとoriginだけのAPP_ORIGINを混同しません。Secretsはサーバーだけに配置します。
6. 関数はJWT検証を有効にしてデプロイします。フロント・関数とも呼出元Originとユーザー本人・owner所属を検証します。招待が成功し所属設定だけ失敗した場合、そのユーザーには店舗権限がありません。自動再招待せずAuthユーザーと所属を管理者が確認します。

## 公開前の必須確認

4ロールの実アカウントと2店舗を用意し、未ログイン・他店・昇格・財務取得・直接書込の拒否、最後の管理者保護、セッション失効、招待リンク、2端末共有・同時編集、タイムアウト後の同一要求再試行を実測します。SupabaseのSecurity Advisorも確認します。DBバックアップと移行対象の承認を経てから実データ移行を行います。mainへの反映・Pages公開は別途事前承認が必要です。
