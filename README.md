# tetu-real

**東武東上線**を主対象に、配線図上で N 両編成の列車を描画し、**手動速度制限表**と**進路グラフ**から先頭位置を力学積分で予測する Phase 1 Web デモ。

現在の収録区間は **池袋〜志木**（14 駅。和光市の東京メトロ線との接続、和光市〜志木の複々線を含む）。線路のつながり・実長・地図上の線形は OpenStreetMap から取り、配線図の横位置は OSM の距離から自動で配置する。地理院タイル（淡色地図）の上にも列車を描ける。

最初に作った **ときわ台〜上板橋** の区間（上板橋構内は参照画像を実測して座標化）は、参照画像との重ね合わせ（`npm run snapshot`・`?diag=kami-itabashi`）用に残している。

> 参照画像（第三者の配線略図）は著作権上の理由でリポジトリに含めていない。比較したい場合はローカルの `sample-img/kamiitabashi.png` に置く（433×285px、上板橋の配線略図）。無い場合、`snapshot` は描画のみを出力し、診断ビューは参照画像なしで表示する。

**デモ: https://kotatu0047.github.io/tetu-real/** （`main` への push で GitHub Actions が自動デプロイ）

配線データの設計方針は [docs/wiring-data.md](docs/wiring-data.md) を参照。

## 起動

```bash
npm install
npm run dev
```

- 上部の「配線図 / 地図 / 両方」で表示を切り替える（`?view=map`・`?view=both` でも指定できる）。地図上の列車をクリックすると選択できる。
- `?diag=kami-itabashi` を付けると、参照画像と配線を重ねる診断ビューになる。
- マウスホイール / ピンチでズーム、ドラッグでパン。「全体」で全体表示、「追従」で選択中の列車を画面の中央に追いかける（最初は追従。ドラッグすると止まる）。

## スクリプト

| コマンド | 内容 |
|----------|------|
| `npm run snapshot` | グラフ整合性チェック（両区間）と、上板橋を参照画像と同じ座標系で描画した `snapshots/kami-itabashi.{current,overlay,diff}.png` の出力（参照画像があれば差分率も） |
| `npm run check-services` | デモの全列車を走らせ、同じエッジ・分岐点に 2 本が同時にいないかを確かめる。各列車の停車駅の着発時刻も表示 |
| `npm run render-scene -- 600 [--lod 0\|1\|2] [--x 3300:6900]` | 指定時刻（秒）の配線図を列車込みで `snapshots/scene-*.png` に出力。`--x` で範囲（世界座標）を絞る |
| `npm run osm:fetch [-- 区間ID]` | OpenStreetMap（Overpass API）から線路・ホームを取り直し、`src/data/tojo/osm/` に保存。区間は `scripts/osm/sections.mjs`（既定は `ikebukuro-shiki`） |
| `npm run osm:geo [-- 区間ID]` | 配線図の各ノードの `osm` 指定から、エッジごとの地図上の線形と実長（とホームの輪郭）を `sections/*.geo.json` に書き出す |
| `npm run osm:speeds [-- 区間ID]` | 分岐器の番数・カーブ半径を推定し、制限速度の目安を `sections/*.speeds.json` と `docs/speed-estimate.md` に書き出す |
| `npm run osm:inspect [-- 区間ID]` | 下調べ用。線路を「線路に沿った距離 × 横のずれ」に伸ばした帯図・分岐点の一覧・ホーム端の座標を `snapshots/osm-<区間>/` に出力 |
| `npm run typecheck` / `npm run lint` / `npm run build` | 型・lint・本番ビルド |

## アーキテクチャ

| 層 | 役割 |
|----|------|
| `types/graph.ts` | ノード・エッジ（`lengthM`, `polyline`, `role`） |
| `graph/build.ts` | `GraphBuilder`（ノード座標から折れ線端点を自動生成）、`validateGraph`、ノード列から進路を作る `buildRoute` |
| `graph/lineLayout.ts` | `LineBuilder`（ノードの段と OSM 上の位置だけで路線の配線を書く）と、OSM の距離から配線図の座標を決める `layoutLine` |
| `graph/route.ts` | 経由ノードの間を実長の最短（分岐器で折り返さない、側線は避ける）でつないで進路を作る `routeVia` |
| `graph/routeGeometry.ts` | 進路を「始端からの距離 s [m]」で扱う。点・接線・区間の折れ線を返す |
| `sim/simulateRoute.ts` | 進路全体で連続した速度プロファイル（加速・減速上限、停車点、**最後尾が抜けるまで有効な速度制限**）を作り、時刻 → 先頭位置 |
| `render/SchematicSvg.tsx` | 配線・ホーム・駅名・列車（車両ごとに線路に沿って曲がる）を SVG で描画。LOD 0 は概略 |
| `render/SchematicViewport.tsx` | パン・ズーム・ピンチ |
| `graph/geo.ts` | 緯度経度と平面座標の変換、geo.json をグラフに付ける `applyGeo` |
| `render/GeoMapView.tsx` | Leaflet と地理院タイルの上に線路・ホーム・列車を描く |
| `data/tojo/` | 区間配線（`sections/*.graph.ts`）、速度制限（`speedLimits.ts`）、デモ運転（`sampleServices.ts`） |
| `scripts/osm/` | OSM の取得（`fetch.mjs`）、実長・線形（`build-geo.mjs`）、速度の推定（`estimate-speeds.mjs`）、下調べ（`inspect.mjs`）。区間の設定は `sections.mjs` |

## データの足し方

1. **下調べ**: `npm run osm:inspect` の帯図（`strip-*.png`）と `junctions.txt`（分岐点の OSM ノード ID とつながる way）、`platforms.txt`（ホーム端の座標）を見る
2. **配線**: `src/data/tojo/sections/ikebukuro-shiki.graph.ts` で `LineBuilder` の `station()` / `node()` / `edge()` / `platform()` を書く。ノードには段（0 = 下り本線、1 = 上り本線）と `osm`（分岐点は OSM のノード ID、ホーム端などは way ID と緯度経度）を指定する。`npm run osm:geo` で実長を作る（つなぎ方が OSM と違うとエラーになる）
3. **速度**: `npm run osm:speeds` の推定値に加え、確認できた値は `src/data/tojo/speedLimits.ts` の `manual` に書く（推定より優先。無いエッジは役割ごとの既定値）
4. **運転**: `src/data/tojo/sampleServices.ts` に経由ノード・停車ノード（`routeVia`）を書き、`npm run check-services` で衝突が無いか確かめる。`entrySpeedKmh` で区間外から進入、`exitRunning` で区間外へ退出

線路のつながりと種類（本線・待避線・側線）、ホームの位置は OSM で確かめたもの。**番線番号・発着番線は未確認なのでデータに入れていない**。デモの発着（普通が待避線、急行が本線、和光市〜志木の外側線・内側線の使い分け）は想定のシナリオで、実際のダイヤではない。分岐器の番数・速度は OSM の線形からの推定。いずれも公式の駅構内図・時刻表・前面展望での確認が必要。

一部の線路は省略している（下板橋の留置線の東側の短い側線群、朝霞の保線用の側線、和光市の検車区の構内、志木の留置線のはしごの一部）。詳しくは `ikebukuro-shiki.graph.ts` の先頭のコメント。

## データの出典

- 線路・ホームの形: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors（ODbL）
- 背景地図: [地理院タイル](https://maps.gsi.go.jp/development/ichiran.html)（淡色地図）

## Phase 2 候補

- 時刻表時刻へのフィードバック（遅れ表示 / 速度スケール調整）
- GTFS / オープンデータ取込
- PWA（ホーム画面追加）

動画からの速度制限自動抽出は意図的に後回し。
