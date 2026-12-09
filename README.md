# tetu-real

**東武東上線**を主対象に、配線図上で N 両編成の列車を描画し、**手動速度制限表**と**進路グラフ**から先頭位置を力学積分で予測する Phase 1 Web デモ。

現在の収録区間は **ときわ台〜上板橋**。上板橋構内は `sample-img/kamiitabashi.png` を実測して座標化している。

> 参照画像（第三者の配線略図）は著作権上の理由でリポジトリに含めていない。比較したい場合はローカルの `sample-img/kamiitabashi.png` に置く（433×285px、上板橋の配線略図）。無い場合、`snapshot` は描画のみを出力し、診断ビューは参照画像なしで表示する。

**デモ: https://kotatu0047.github.io/tetu-real/** （`main` への push で GitHub Actions が自動デプロイ）

配線データの設計方針は [docs/wiring-data.md](docs/wiring-data.md) を参照。

## 起動

```bash
npm install
npm run dev
```

- `?diag=kami-itabashi` を付けると、参照画像と配線を重ねる診断ビューになる。
- マウスホイール / ピンチでズーム、ドラッグでパン。「全体」で全体表示へ戻る。

## スクリプト

| コマンド | 内容 |
|----------|------|
| `npm run snapshot` | 上板橋を参照画像と同じ座標系で描画し、`snapshots/kami-itabashi.{current,overlay,diff}.png` を出力（差分率を表示）。グラフ整合性チェックも行う |
| `npm run render-scene -- 60 125 [--lod 0\|1\|2]` | 指定時刻の全区間・列車込みの描画を `snapshots/scene-*.png` に出力 |
| `npm run typecheck` / `npm run lint` / `npm run build` | 型・lint・本番ビルド |

## アーキテクチャ

| 層 | 役割 |
|----|------|
| `types/graph.ts` | ノード・エッジ（`lengthM`, `polyline`, `role`） |
| `graph/build.ts` | `GraphBuilder`（ノード座標から折れ線端点を自動生成）、`validateGraph`、ノード列から進路を作る `buildRoute` |
| `graph/routeGeometry.ts` | 進路を「始端からの距離 s [m]」で扱う。点・接線・区間の折れ線を返す |
| `sim/simulateRoute.ts` | 進路全体で連続した速度プロファイル（加速・減速上限、停車点、**最後尾が抜けるまで有効な速度制限**）を作り、時刻 → 先頭位置 |
| `render/SchematicSvg.tsx` | 配線・ホーム・駅名・列車（車両ごとに線路に沿って曲がる）を SVG で描画。LOD 0 は概略 |
| `render/SchematicViewport.tsx` | パン・ズーム・ピンチ |
| `data/tojo/` | 区間配線（`sections/*.graph.ts`）、速度制限（`speedLimits.ts`）、デモ運転（`sampleServices.ts`） |

## データの足し方

1. **配線**: `src/data/tojo/sections/*.graph.ts` で `GraphBuilder` の `node()` / `edge()` を追加（`role` で既定速度と LOD が決まる）
2. **速度**: `src/data/tojo/speedLimits.ts` に `edgeId: km/h` を追加（無いエッジは役割ごとの既定値）
3. **運転**: `src/data/tojo/sampleServices.ts` にノード列と停車ノード（`buildRoute`）を書く。`entrySpeedKmh` で区間外から進入、`exitRunning` で区間外へ退出

番線番号・速度・距離はデモ用の仮値。公式資料・前面展望での確認が必要。

## Phase 2 候補

- 時刻表時刻へのフィードバック（遅れ表示 / 速度スケール調整）
- GTFS / オープンデータ取込
- PWA（ホーム画面追加）
- 地図タイル上へのオーバーレイ

動画からの速度制限自動抽出は意図的に後回し。
