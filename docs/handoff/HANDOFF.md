# tetu-real 引き継ぎ資料（2026-12-09 作成、2026-12-12 更新）

別のPCや新しい会話で作業を再開するための資料。まずこのファイルを読み、詳しい経緯は会話ログ（8章）を見る。作業の決まり（日本語で書く、push は確認する、など）はリポジトリ直下の `CLAUDE.md` にあり、Claude Code が自動で読み込む。

> リポジトリ（public）に入れているのは `HANDOFF.md` と会話ログ（Markdown）だけ。参照画像（第三者の図）と Claude Code の会話データ（`.jsonl`、個人情報を含む）はリポジトリに入れていない（6章・7章）。

## 1. プロジェクトの現状（2026-12-12）

- **リポジトリ**: https://github.com/kotatu0047/tetu-real （public、`main`）
- **デモ**: https://kotatu0047.github.io/tetu-real/ （`main` へ push すると GitHub Actions が lint・ビルドして自動デプロイ）。`?view=map`・`?view=both` で地図表示
- **状態**: 作業ツリーはクリーンで、すべて push 済み。デプロイも成功している
- **内容**: 東武東上線 ときわ台〜上板橋 の配線図（SVG）と地図の上に、速度制限表と進路グラフから計算した列車を走らせる Web デモ
- **技術**: React 19 + TypeScript + Vite 8、地図は Leaflet + 地理院タイル（淡色地図）。線路の形は OpenStreetMap（OSM）。開発用に resvg / sharp / pixelmatch（スナップショット比較）
- **依存パッケージ**: `npm audit` は 0 件（2026-12-12 に vite 5→8、@vitejs/plugin-react 4→6、sharp 0.34→0.35 へ更新）
- **Actions**: 2026-12-12 に各 action を Node 24 対応の版（checkout v7・setup-node v7・configure-pages v6・upload-pages-artifact v5・deploy-pages v5）へ上げ、「Node.js 20 は非推奨」の警告は解消した

### 主なコマンド
| コマンド | 内容 |
|---|---|
| `npm ci` | 依存関係を入れる（Node 22.19 で動作確認。Vite 8 は Node 20.19 / 22.12 以上が必要） |
| `npm run dev` | 開発サーバー |
| `npm run build` / `npm run lint` / `npm run typecheck` | ビルド・lint・型チェック |
| `npm run snapshot` | 上板橋の配線図をヘッドレスで描画し、参照画像があれば重ねて差分を `snapshots/` に出す |
| `npm run render-scene -- 60 125` | 指定時刻（秒）の画面を `snapshots/scene-*.png` に書き出す |
| `npm run osm:fetch` | OSM（Overpass API）から線路・ホームを取り直し、`src/data/tojo/osm/` に保存 |
| `npm run osm:geo` | 配線図の各ノードの `osm` 指定から、エッジごとの地図上の線形と実長を `sections/*.geo.json` に書き出す |
| `npm run osm:speeds` | 分岐器の番数・カーブ半径を推定し、制限速度の目安を `sections/*.speeds.json` と `docs/speed-estimate.md` に書き出す |
| `?diag=kami-itabashi` | 診断ビュー（参照画像があれば重ねて表示） |

### データの流れ
1. `sections/tokiwadai-kamiitabashi.graph.ts`：配線のつながり・配線図の座標・各ノードの OSM 上の位置（分岐点は OSM のノード ID、ホーム端などは線路名＋近くの緯度経度）
2. `npm run osm:geo` → `sections/tokiwadai-kamiitabashi.geo.json`：エッジごとの実長と地図上の線形。`data/tojo/index.ts` の `applyGeo` でグラフに付く
3. `npm run osm:speeds` → `sections/tokiwadai-kamiitabashi.speeds.json`：推定の制限速度。`speedLimits.ts` の `manual`（手で書いた値）が優先

## 2. これまでにやったこと

### 2026-12-09（元のPC）
1. **改修**（ユーザーの依頼「問題が多いので自分で改修して」）
   - 上板橋の配線を参照画像からピクセル単位で測り直して作り直した（4線・島式ホーム2面・渡り線2か所・引上線）。参照画像との差分は 16.0% → 4.44%
   - 配線データを `GraphBuilder` で組み立てる方式に変更。データの矛盾はスナップショット実行時に自動チェック
   - シミュレーションを経路全体で速度がつながる方式に書き直した（制限速度は最後尾が抜けるまで有効）
   - 描画と画面操作の不具合を修正。ピンチズームを追加
   - デモの運転シナリオ：下り普通が下り待避線で待避し、急行が下り本線を通過して追い抜く。上り普通は上り待避線に停車
2. **git init、public リポジトリの作成、GitHub Pages での公開**
3. **地図表示の調査**（OSM）と、**ユーザーの Scrapbox「鉄道データ」の確認**（5章）

### 2026-12-12（別PCで再開）
1. **OSM のデータ取得**：`scripts/osm/fetch.mjs`。使う way は ID で明示（範囲内の中板橋の側線などは除く）
2. **実長への置き換え**：`scripts/osm/build-geo.mjs` がノード間を OSM の線路網でつなぎ、経路の途中に別ノードがある・35°以上折れる・線路から 5 m 以上離れる、のどれかでエラーにする。駅間は仮の 950 m → 約 886 m
3. **地図表示**：「配線図 / 地図 / 両方」の切り替え式（ユーザーが未回答だったので両方選べるようにした）。地図上の列車をクリックで選択。配線図は池袋が左、地図は地形どおり池袋が右（東）
4. **制限速度の推定**：`scripts/osm/estimate-speeds.mjs`。分岐点から 30 m 先の離れ e から R ≈ 30²/(2e) で半径を出し、番数に当てはめた。上板橋は 10番 6か所、8番 2か所（川越方の渡り線）、12番 1か所（池袋方、上り本線→上副線）。本線は 100 km/h 未満に落とすカーブなし。根拠と表は `docs/speed-estimate.md`
5. **依存パッケージの脆弱性対応**：21件 → 0件。公開サイトに含まれる依存（react・react-dom・leaflet）には元々 0件で、すべて開発用ツールのものだった
6. **記述の訂正**：「番線番号は OSM で確認した」は誤り。OSM で確かめられたのは線路の種類だけ（3章）

## 3. 未確認のこと・次の候補

### 未確認の仮の値
- **番線番号（1〜4番線）**：配線図の上から順に振った仮の番号。OSM には番線番号のタグが無い。OSM で確かめたのは線路の種類と並び（南から 下副線・下り本線・上副線・上り本線、ホームは 下副線と下り本線の間・上副線と上り本線の間）だけ
  - データ内の `platform-kamiitabashi-12` / `-34`（OSM のホームの role 名）と `line:1` などのタグに仮の番号が残っている。番号が分かったらまとめて直す
- **発着番線**：デモの「普通が待避、急行が通過」は待避駅によくある想定のシナリオ
- **分岐器の番数と速度**：OSM の手描きの線形からの推定で、番数は 1 段階ずれうる。番数ごとの半径・速度（8番 140 m・25 km/h、10番 200 m・35 km/h、12番 300 m・45 km/h、16番 530 m・60 km/h）も一般的な目安。確かめたのは「10番は半径 200 m 程度」だけ
- **駅間・ときわ台付近の速度**：`speedLimits.ts` の `manual` にある 95 km/h はデモ用の仮値

### 確かめ方（ユーザーが調べに行く予定）
- 番線番号：東武の公式サイトの駅構内図、駅の案内表示
- 発着番線：時刻表、前面展望の動画
- 分岐器：jtqsw192「分岐番数と曲率半径、制限速度」 https://jtqsw192.nobody.jp/FIG/300/point123.htm の表で目安の表を置き換える。場所ごとの番数は現地の標記（「10#」など）や前面展望の速度制限標識。Scrapbox のリンク先には上板橋の場所ごとの番数を書いたサイトは見当たらなかった
- 分かった値は `speedLimits.ts` の `manual` に書く（推定より優先される）

### その他の候補
- 区間を増やす（`line.meta.ts` の `sections` に候補あり）。新しい区間も OSM の手順（fetch → graph.ts に osm 指定 → osm:geo → osm:speeds）で作れる

## 4. OSM について

- 上板橋付近の東上線は線路1本ずつ登録されている。`railway:track_ref=下副線` / `上副線`、引上線は `service=siding`
- 出典「© OpenStreetMap contributors」（ODbL）を表示すれば公開リポジトリに入れてよい。README と地図の右下に表示している
- 線路の間隔は 4〜5 m しかないため、駅全体が見える縮尺では列車が線路をまたいで重なる（地図の車両の太さは縮尺に合わせて変わる）
- Overpass API は混んでいると 502 などで失敗する。`fetch.mjs` は 5 回までリトライする
- WSL では Node の `fetch` が接続の試行時間切れ（既定 250 ms）で失敗するので、`fetch.mjs` で `setDefaultAutoSelectFamilyAttemptTimeout(5000)` にしている

## 5. データ源の確認結果（Scrapbox「鉄道データ」より）

https://scrapbox.io/mirokuzi/%E9%89%84%E9%81%93%E3%83%87%E3%83%BC%E3%82%BF

| データ | 使えるか | 使い道 |
|---|---|---|
| OpenStreetMap | 使っている（出典表示が必要） | 線路1本ずつの形、実長、分岐器・カーブの推定 |
| 地理院タイル（淡色地図） | 使っている（出典表示が必要） | 地図の背景 |
| 国土数値情報 N02 鉄道データ | 使える（2020年度版はオープンデータ、他年度は商用可） | 路線全体の形、カーブ半径。線路1本ずつではないので番線の区別はできない |
| 駅データ.jp | 使える（加工・第三者提供可。無料版は会員登録が必要） | 駅の座標と名前の基準 |
| 配線略図.net | 参照のみ。配布しない | 参照画像の出どころ |
| 分岐器の番数と制限速度の解説（jtqsw192 ほか） | 参照 | 推定に使った番数ごとの目安を根拠のある値にする（未着手） |
| 線形の可視化記事（halpha656） | 参照 | N02 からカーブ半径を求める方法 |
| Yahoo!乗換案内のスクレイピング | 避ける | 規約で自動取得が禁止されている可能性が高い |
| 駅すぱあと API | 規約次第 | 評価用キーで取ったデータの保存可否が不明 |
| 有志サイト（T-TAKE、えれサイトなど） | 参照のみ | 関西・JR中心で東上線のデータはほぼない |
| 公共交通オープンデータセンター（ODPT） | 未確認 | サイトにつながらず、東武のデータの有無は未確認 |

時刻表・運用・編成のデータは東上線について乏しいため、先に配線と走り方の精度を上げる方針。

## 6. 守ること・注意点

- 作業の決まりは `CLAUDE.md` にまとめた（日本語で書く、push はその都度確認する、参照画像をコミットしない、確認の手順など）。決まりを変えるときは `CLAUDE.md` を直す
- **リポジトリは public。** 第三者の配線略図（配線略図.net のスクリーンショット）は `.gitignore` にしてあり、絶対にコミットしない：`sample-img/`、`public/wiring-ref.png`、`public/tojo-wiring-ref.png`、`snapshots/`
  - これらは元のPCの引き継ぎフォルダ（`/home/yamam/repo/tetu-real-handoff/`、`tetu-real-handoff.tar.gz`）の `ref-images/` にだけある。**2026-12-12 の作業PCには置いていない**（比較が飛ばされるだけで、ビルドやスナップショットは動く）
- 会話ログをリポジトリに入れるときは、メールアドレスなどの個人情報が含まれていないか確かめる
- コミットの作者メールは git のグローバル設定のものが公開履歴に載る
- 改修前（git 管理前）のコードのバックアップは元のPCの `/home/yamam/repo/tetu-real.backup-20261209/` にだけある
- 配線図は縮尺が一定でないため、駅間では列車が約2.6倍縮んで描かれる（実長は OSM、配線図上の長さは描画用）
- ブラウザでの確認：作業PCにはブラウザが無いので、2026-12-12 はセッションの一時フォルダに Playwright のヘッドレス Chromium と不足ライブラリ（libasound）を入れて確認した。一時フォルダなので消えている。必要ならまた同じように入れる

## 7. 再開のしかた

```bash
git clone https://github.com/kotatu0047/tetu-real.git   # 既にあれば git pull
cd tetu-real
npm ci
# 参照画像を使う場合（コミットしないこと）
cp -r <引き継ぎフォルダ>/ref-images/sample-img ./sample-img
cp <引き継ぎフォルダ>/ref-images/*.png ./public/
npm run dev
```

Claude Code で再開するときは、最初にこの `HANDOFF.md` を読ませ、3章の「未確認のこと・次の候補」から進めたいものを伝える。

### Claude Code の会話そのものを引き継ぐ場合（任意）
Claude Code は会話を `~/.claude/projects/<作業フォルダのパスの / を - にした名前>/` に保存している（例：`/home/yamam/repo/tetu-real` なら `~/.claude/projects/-home-yamam-repo-tetu-real/`）。会話データ（`.jsonl`）は個人情報を含むためリポジトリには入れていない。別のPCへ移すときは、このフォルダの `.jsonl` をコピーすると `claude --resume` で一覧に出る。

| PC | 会話データ | Claude のメモ（`memory/`） |
|---|---|---|
| 元のPC | `af860922-…`（改修〜中断）、`e9cb6743-…`（再起動後）。引き継ぎフォルダの `claude-session/` にもコピーあり | `tetu-real-refactor-2026-12.md` |
| 2026-12-12 の作業PC | `33434ac8-fc2c-4ac2-b873-b51fe67a2b40.jsonl`（OSM・地図・速度推定・依存更新） | なし（決まりは `CLAUDE.md` に移した） |

メモを移すときは、`memory/` に置いて同じフォルダの `MEMORY.md` に1行の索引を足す。

## 8. 引き継ぎファイルの一覧

| ファイル | 内容 |
|---|---|
| `HANDOFF.md` | この資料 |
| `log-1-refactor-session.md` | 会話ログ1（改修〜OSM 調査、再起動で中断）。ツール呼び出しは先頭だけ |
| `log-2-after-reboot.md` | 会話ログ2（再起動後、引き継ぎ資料を作るまで） |
| `log-3-osm-map-session.md` | 会話ログ3（別PCで再開：OSM・地図表示・速度推定・依存更新・記述の訂正・Actions の警告・CLAUDE.md、2026-12-12〜13） |
| `claude-session/`（元のPCの tar.gz のみ） | Claude Code の会話データ（`.jsonl`）とメモ |
| `ref-images/`（元のPCの tar.gz のみ） | git に入れていない参照画像（第三者の図。公開・コミットしない） |
