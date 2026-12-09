# 配線図データの持ち方

## 結論

| 用途 | 形式 |
|------|------|
| シミュレーション・進路・N両配置 | **JSON（グラフ）が必須** |
| 速度制限・時刻表 | **別 JSON**（edgeId / serviceId で参照） |
| 配線図の見た目（背景・編集の手がかり） | **画像は任意**（PNG/SVG を薄く重ねるだけ） |

画像だけをアプリの入力にすると、

- 「今どの線分にいるか」が取れない
- 分岐・進路の妥当性チェックができない
- 速度積分の距離 `lengthM` がない

ため、**ロジックは必ず構造化グラフ**、画像は人間向けの参照層にします。

## 推奨レイヤ（4つに分ける）

```
topology/     … ノード・エッジ・lengthM（進路の真実）
layout/       … 配線図 SVG 座標 polyline（描画の真実）
geo/          … lat/lon または chainage ↔ 地図（任意）
operations/   … speedLimits, timetable, routes
```

1つの巨大 JSON に全部入れても動きますが、東上線のように **80km・車庫多数** だと区間ファイルに分割した方が編集しやすいです。

## グラフ JSON の形（本プロジェクト）

`TrackGraph`（`src/types/graph.ts`）と同じ形です。

```json
{
  "meta": { "line": "tobu-tojo", "section": "wakoshi", "name": "和光市付近" },
  "nodes": {
    "wako_j1": { "id": "wako_j1", "x": 400, "y": 120, "chainageM": 18500, "label": "和光市分岐" }
  },
  "edges": {
    "wako_up_e": {
      "id": "wako_up_e",
      "from": "wako_w",
      "to": "wako_e",
      "lengthM": 320,
      "polyline": [{ "x": 200, "y": 100 }, { "x": 600, "y": 100 }],
      "tags": ["main", "up"]
    }
  }
}
```

### フィールドの意味

| フィールド | 必須 | 説明 |
|-----------|------|------|
| `lengthM` | ○ | 力学・N両配置の距離。GPS から逆算しても、公式配線から入れてもよい |
| `polyline` | 描画するなら ○ | 配線図上の折れ線。分岐は中間点で表現 |
| `from` / `to` | ○ | 有向ではなく「無向＋forward フラグ」で使う（現行 sim と同じ） |
| `lat` / `lon` | △ | 地図オーバーレイ用。なくても配線図シミュは可 |
| `chainageM` | 推奨 | 線路距離標（池袋=0 など）。区間をつなぐときのキー |

## 東上線のような長い配線図の digitize 手順

1. **区間に切る**（例: 池袋、和光市、川越市、森林公園、寄居）
2. 各区間で **ノードを打つ**（分岐点・ホーム端・車庫入口・終端）
3. **エッジを結ぶ** + `lengthM` を入れる（配線図縮尺ではなく実長）
4. **polyline** は配線図画像に合わせて x,y を入れる（エディタ or 自作ツール）
5. `speedLimits.json` に edgeId → km/h（前面展望はここだけ手作業）
6. `routes` / GTFS から **edgeId の列** を作る

一気に全線は現実的ではないので、**運転で使う区間から**（例: 池袋→和光市、森林公園車庫入出庫）増やします。

## 画像の使いどころ

- `public/tojo-wiring-ref.png` を SVG の `<image opacity=0.15>` で重ねる
- 座標合わせは目視。合わないときは **layout だけ直す**（topology はそのまま）

将来: Inkscape / Figma 上のパスをエクスポート → polyline 自動取込も可（Phase 2）。

## やらない方がよいこと（Phase 1）

- 画像のピクセル列を走査して自動グラフ化（コスト大・精度低）
- 1枚 PNG から距離・分岐を ML 抽出（配線図自動読取は研究課題レベル）

## ファイル配置（本リポジトリ）

```
src/data/tojo/
  line.meta.ts          # 全線メタ・区間一覧
  sections/
    tokiwadai-kamiitabashi.graph.ts   # 最初のサンプル区間
  speedLimits.ts        # 東上線用 vmax（区間ごとに増やす）
  sampleServices.ts
```

区間 graph は TypeScript でも JSON でもよい。編集 UI ができるまでは TS の方が型チェックが効きます。

## パン/ズームと LOD（描画のみ）

地図タイルは使わず、**schematic 世界座標**上で Google マップのように操作する。

| LOD | 目安 scale | 表示 |
|-----|------------|------|
| L0 | &lt; 0.45 | 2本のコリドー線 + 駅アイコン（`StationSummary`） |
| L1 | 0.45 – 1.1 | ホーム・本線・通過線（`lodMin: 1`） |
| L2 | ≥ 1.1 | 渡り線・留置線（`lodMin: 2`） |

- **シミュレーション**は常にフルグラフ（`lodMin` を無視）
- **列車**は L0 でコリドーへ射影（[`src/render/lod.ts`](src/render/lod.ts) の `projectHeadForLod`）
- エッジに `lodMin`, `role`, `stationId` を付与（[`src/types/graph.ts`](src/types/graph.ts)）
- 区間メタ: [`SectionSchematic`](src/types/schematic.ts)（駅 bbox・コリドー座標）
- UI: [`SchematicViewport`](src/render/SchematicViewport.tsx) + [`SchematicSvg`](src/render/SchematicSvg.tsx)

### 駅レイアウト種別

- `island2` … ときわ台（1島2線）
- `island4` … 成増・上板橋（通過線 + 2島式ホーム）
