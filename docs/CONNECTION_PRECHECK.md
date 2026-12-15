# 接続問題と追加品質確認（2026-12-15）

## GitHub権限の更新と再検証

利用者の本人確認後、連携アプリにはcodeのRead and write権限がある一方、Repository accessにtorishu-managerが含まれていないことを確認しました。利用者が既存3リポジトリの選択を維持してtorishu-managerを追加・保存し、GitHub画面の更新完了表示とSelected 4 repositoriesを確認しました。

この記録のdevelop/v1.1へのContents API更新を、書込権限の再検証として実施します。反映結果はコミットと取得内容の一致で確認します。main・Pages・既存Supabaseプロジェクトは変更しません。無料枠上限と実DBの検証待ちは継続しています。

## Supabase

公式Free上限は有効2プロジェクトで、Owner/Administratorとして所属する全組織を通算します。課金は組織単位ですが、無料プロジェクト数は組織を分けても増えません。現在の2プロジェクトを継続する前提では、3件目のホスト型Free作成を許す一般的な方法は確認できません。無料枠回避のための複数アカウント作成や名義変更は提案しません。特例の可否は公式サポートに問い合わせる必要があり、承認される保証はありません。

| 案 | 月額目安USD | 条件・評価 |
|---|---:|---|
| ローカル専用Supabaseで開発 | サービス利用料0 | PC資源・Docker等の利用条件と電気代は別。外部公開しない開発環境。現PCにはDocker/CLIなし |
| 別組織をFreeで新設 | 作成不可 | 既存2件と通算されるため解決しない |
| TORISHU専用の新しいPro組織・Micro1件 | 約25/月から | 既存Free組織・2件を維持可能。推奨するホスト型本番候補。別途事前承認が必要 |
| 現組織をPro化しMicro3件 | 約45/月 | 25＋計算資源30−クレジット10の試算。既存2件も有料組織になるため今回の方針に不適合 |
| 自社サーバーへのself-host | インフラ次第 | ソフトウェア費用とは別にサーバー、監視、更新、バックアップ、復旧運用が必要 |

金額は通常の月間Micro稼働・基本料金の概算で、税、為替、超過利用、オプションは含みません。Proは料金上限付き定額保証ではありません。新規契約・カード登録・プラン変更は一切していません。

独立プロジェクトはDB/Auth/APIキー/バックアップ/障害影響を分離でき、営業データ・スタッフ情報を他アプリと混在させずに運用できます。同じSupabase内にスキーマだけ分ける案は独立プロジェクト要件を満たさず、既存プロジェクト変更にもなるため採用しません。

公式根拠：

- https://supabase.com/docs/guides/platform/billing-on-supabase
- https://supabase.com/docs/guides/platform/billing-faq
- https://supabase.com/pricing
- https://supabase.com/kb/troubleshooting/keeping-free-projects-after-pro-upgrade-Kf9Xm2
- https://supabase.com/docs/guides/local-development/database-migrations
- https://supabase.com/docs/guides/self-hosting

## GitHub診断（権限追加前の記録）

本人認証のユーザー名はsarumarugouki。リポジトリ情報のpermissionsはadmin=true/push=trueです。これだけで連携トークンのContents書込を証明することはできません。ブランチ一覧ではmainとdevelop/v1.1のprotected=false、rulesets一覧は空でした。

開発ブランチへの新規ドキュメント作成（Contents API）で、以下を再現しました。書込は成立していません。

```text
PUT /repos/sarumarugouki/torishu-manager/contents/docs/CONNECTION_PRECHECK.md
403 Resource not accessible by integration
documentation_url: https://docs.github.com/rest/repos/contents#create-or-update-file-contents
```

mainのbranch protection詳細取得も403でした。ただし連携のAdministration権限がない場合にも起きるため、保護設定が書込を拒否した証拠ではありません。今回のContentsエラー、本人push権限、protected=falseから、連携トークンの権限不足を第一候補と判断しています。インストールの実権限は本人再確認画面の先にあり、未確認です。

Installed GitHub AppsにChatGPT Codex Connectorのインストールを確認しました。ConfigureはGitHubのConfirm access（メールによる本人確認）で止まります。

利用者の操作：

1. https://github.com/settings/installations を開き、ChatGPT Codex Connector → Configureを選ぶ。
2. Confirm accessが出たらVerify via emailを押し、本人がメールの確認を完了する。確認コードやパスワードをチャットへ送らない。
3. Repository accessでtorishu-managerが対象か確認する。他の既存リポジトリの選択を外さない。追加が必要なら、そのリポジトリだけ追加する。
4. PermissionsでContentsのRead and write（画面によってCodeのRead and write表記）を確認する。新しい権限のReview requestがある場合、対象と範囲を確認して承認する。
5. Contentsがread-onlyのまま変更欄も追加権限要求もない場合、利用者がGitHub Appの定義を自由に書き換えることはできない。ChatGPT側の同じアカウントでGitHub再認証を行い、改善しなければ連携提供元にエンドポイントと上記403を提示する。

アプリのアンインストール・全リポジトリへの権限拡大・他プロジェクトの権限変更・トークンのチャット貼付は不要です。GitHub ActionsのGITHUB_TOKEN permissionsを変更しても、この外部連携の権限問題を直接解決するものではありません。

公式根拠：

- https://docs.github.com/en/rest/using-the-rest-api/troubleshooting-the-rest-api
- https://docs.github.com/en/apps/using-github-apps/reviewing-and-modifying-installed-github-apps

## 追加点検

下記の「実装」はローカルSQL/コードの確認結果で、実Supabaseに適用済みという意味ではありません。

| 要件 | 点検結果 |
|---|---|
| 店舗分離 | store_id・所属判定・複合FK・RLS/RPCに実装。実DBの他店拒否テストは未実行 |
| スタッフの財務制限 | 売上日報・価格・原価のSELECT/RPCを拒否する原稿。人件費/利益テーブルは未作成 |
| 現場端末 | device＋固定station、有効な場所を確認。設定・日報・財務アクセス不可。登録画面は後続 |
| 最後の管理者 | 同じ店舗行ロックとトリガーで最後のowner変更を拒否。実際の競合試験は未実施 |
| 自己昇格 | 直接書込権限なし。所属変更RPCは現在のownerだけ許可 |
| 複数回仕込み/廃棄 | eventごとのID・場所・段階・actorを持つ将来設計。V1.2/1.3で実装 |
| 同時編集 | 店舗revision＋行ロック＋競合拒否。NULL revisionで判定を迂回できる問題を今回原稿で修正 |
| 二重登録 | 店舗＋営業日一意、要求UUID＋内容ハッシュ＋結果保存。端末間実測は未実施 |
| 訂正/取消履歴 | 現版は操作メタデータのみ。元の値の完全な履歴・イベント取消は後続実装 |
| Airレジ商品ID | 外部IDをstore/providerごとに保持する対応表の設計のみ。商品コードで推測結合しない |
| CSV重複 | 旧JSON移行のハッシュを実装。Airレジ/シフトCSVはraw bytesハッシュ・業務キー・版による設計のみ |
| 未取得 | 将来の外部データにはNULL＋取得状態を設計。現版の日報は手入力であり外部取得状態の実装は未了 |
| 日本時間 | 営業日はAsia/Tokyoのdate、時刻履歴はtimestamptz。既存のTZ非依存計算テストを維持 |

元コミット76f3137と元ZIPは変更せず保全しています。追加修正はその子コミットとして管理し、履歴の強制上書きは行いません。
