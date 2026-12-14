# データ構造・計算仕様

## JSON v1

ルートは `{schemaVersion:1, settings, products:[], reports:[]}`。

settings: name（店舗名）、open/close（同日営業時間）、closed（曜日番号0日曜〜6土曜）、holidays（YYYY-MM-DD配列）、daily（円整数）、weekdayTargets（曜日番号→円整数、未指定はdaily）、reporters（表示名配列）。月間目標は保存せず営業予定日から導出します。

products: id（UUID）、code（一意）、name、category、price/cost（円整数）、unit、carry（繰越可否）、order、active、sample（仮情報フラグ）。初期商品だけ固定ID。コードの重複不可。無効化は将来の新規日報に適用、既存記録は維持。

reports: id（UUID）、date（一意・営業日）、reporter、weather、temperature（任意）、open/close、target、cash/cashless/other、customers、register（符号付き整数）、status（draft/submitted）、sample、updatedAt（ISO UTC）、items、situation/busy/feedback/complaint/equipment/order/handover/notes（文字列）。個人情報は記入しない運用を想定。

items: productId、code、name、unit、carry（商品スナップショット）、previous/prepared/sold/waste/next（数量）、reason、soldOut、note。kg/gのみ小数3桁入力可、他は整数。未登録商品の過去スナップショットも読めます。

## 計算

| 指標 | 式・扱い |
| --- | --- |
| 本日売上 | 現金＋キャッシュレス＋その他決済 |
| 客単価 | 売上÷来客数（0人はデータなし） |
| 目標達成率 | 売上÷目標×100（目標0はデータなし） |
| 前週同曜日比 | （当日売上÷7日前売上−1）×100。提出済み両日が必要 |
| 月間目標 | 水曜等の定休・臨時休業を除いた各日の日別目標合計 |
| 月間客単価 | 月売上合計÷月来客数合計（単価の日平均ではない） |
| 数量差異 | 前日繰越＋仕込み−販売−廃棄−翌日繰越。提出時の許容誤差0.000001 |
| 廃棄率 | 廃棄÷（前日繰越＋仕込み）×100。集計時は分子・分母を各々合算 |
| 繰越自動入力 | 直前暦日の実データ・提出済み日報から、繰越可能商品のnextを初期値に反映。休業をまたぐ自動反映なし |
| 曜日・天気平均 | 選択月の提出済み日報の平均。未提出・休業予定日は分母に含めない |
| 週売上 | 月曜始まり。選択月内の提出実績のみ（境界週は部分集計） |
| 月・年間売上 | 月別は選択年の全提出記録、年間は全登録年の提出記録 |
| 前月比・前年同月比 | 月累計同士の比較。比較先なし・比較先0ならデータなし。月途中と前月全月の比較である点に注意 |
| 月末予測 | 対象月実績合計＋対象月の本日以前の営業予定日にある提出実績の平均×本日以降の残営業予定日数。対象実績なしはデータなし |

予測は単純算術式でAIではありません。未提出分の売上は補完しません。営業予定と実営業が異なる場合は設定を修正してください。将来月に実績がなくても予測を作りません。日別の目標は保存時の値を保持し、設定変更後に過去の日報目標は書き換えません。月間目標は現在の営業設定に従うため再計算されます。

数量・ランキング・グラフは管理単位別に計算。本・kg・個を合算しません。同じ単位でのみ順位を付けます。異なるデータ種別は集計しません。未記録はデータなし、記録された0は0として扱います。

## Ver.1.1移行

1. JSONバックアップを取得し仮データ・サンプルを整理。
2. Supabaseにstores、profiles、store_members、products、reports、report_items、store_settingsを作成。reportsは(store_id,business_date)一意、金額は整数、数量はdecimal。
3. AuthとRLSで経営者・店長・スタッフの店舗別アクセス制御を実装。サーバー側で入力・金額・数量整合性を再検証。
4. app.jsの読み書きをrepositoryモジュールに切り出し、localStorageアダプターからDB実装へ交換。core.jsの純粋関数とUIは再利用。
5. v1 JSONを管理者専用インポートで検証→一括トランザクション。旧UUID、日付、スナップショットを維持。再取込用の一意キーを持たせ重複を防ぐ。
6. DBと旧JSONの売上・件数・単位別数量を照合し、権限別テスト・端末同期テスト後に本番切替。

承認や修正履歴はVer.1.2以降。Airレジ・AIとの接続は別段階で費用とデータ取扱いを確認して導入します。
