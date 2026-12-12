# CLAUDE.md

東武東上線の配線図と地図の上で列車を走らせる Web デモ（React + TypeScript + Vite、地図は Leaflet）。
概要・コマンド・構成は README.md、作業の経緯と未確認の値は docs/handoff/HANDOFF.md を読む。

## やり取り

- **会話・作業報告・確認の質問は必ず日本語で書く。** 長い作業のあとの最終報告も日本語。コミットメッセージは英語のまま
- **push・公開など外に出る操作は、その都度ユーザーに確認してから行う。** 前に許可をもらっていても、次の push は改めて聞く
- 推定・仮の値を「確認済み」と書かない。OSM で分かること（線路の種類・形）と分からないこと（番線番号・発着番線・分岐器の実際の番数）を分けて書く

## 公開リポジトリとしての注意

- リポジトリは public。`main` へ push すると GitHub Actions が GitHub Pages へ自動デプロイする
- **第三者の配線略図（配線略図.net のスクリーンショット）は絶対にコミットしない。** `sample-img/`、`public/wiring-ref.png`、`public/tojo-wiring-ref.png`、`snapshots/` は `.gitignore` 済み。無くてもビルド・スナップショットは動く（比較が省かれるだけ）
- 会話ログなどをコミットする前に、メールアドレスなどの個人情報が含まれていないか確かめる
- OpenStreetMap（ODbL）と地理院タイルの出典表示を消さない（README・地図の右下）

## 確認の手順

変更したら次を通す。

```bash
npm run typecheck && npm run lint && npm run build
npm run snapshot   # グラフの整合性チェックを含む
```

- 配線データ（`src/data/tojo/sections/*.graph.ts`）や OSM の位置指定を変えたら `npm run osm:geo` で `*.geo.json` を作り直す。速度の推定も変わりうるので `npm run osm:speeds` も実行する
- 生成物（`*.geo.json`・`*.speeds.json`・`docs/speed-estimate.md`）は手で編集しない。スクリプトを直して作り直す
- 走り方を変えたら、デモの追い抜き（下りは上板橋、上りは成増で普通が待避線に入り、急行が先に行く）が成り立つか、`npm run check-services` の衝突チェックと着発時刻で確かめる
- 画面の確認にはブラウザが要る。作業PCに無いときは、セッションの一時フォルダに Playwright のヘッドレス Chromium を入れる（WSL では libasound を .deb から取り出して `LD_LIBRARY_PATH` で渡した）。プロジェクトには追加しない

## データの決まり

- アプリの区間は池袋〜志木（`sections/ikebukuro-shiki.graph.ts`、`LineBuilder`）。配線のつながり・各ノードの段・OSM 上の位置をここに書き、配線図の横位置は OSM の距離から自動で決まる。実長も OSM から作る
- `tokiwadai-kamiitabashi.*` は参照画像との比較（`snapshot`・`?diag`）用の旧区間。アプリでは使っていない
- デモの運転（`sampleServices.ts`）を変えたら `npm run check-services` で衝突が 0 件か確かめる
- 制限速度は `speedLimits.ts`。推定（`*.speeds.json`）より `manual` が優先。確認できた値は `manual` に書く
- 配線図は池袋が左、地図は地形どおり池袋が右（東）
- WSL で Node から外部 API に繋ぐと接続の試行時間切れで失敗することがある（`scripts/osm/fetch.mjs` の `setDefaultAutoSelectFamilyAttemptTimeout` を参照）
