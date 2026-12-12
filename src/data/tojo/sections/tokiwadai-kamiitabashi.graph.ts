import { GraphBuilder } from '../../../graph/build';
import type { SectionSchematic } from '../../../types/schematic';

/**
 * 東上線 ときわ台〜上板橋 の配線（左=池袋方面 / 右=川越市方面）。
 *
 * 上板橋構内は sample-img/kamiitabashi.png（433×285px）を実測して座標化している:
 *   世界座標 X = KI_REF.x + 3 × (参照px X + 0.5),  Y = KI_REF.y + 3 × (参照px Y + 0.5)
 * 参照の描画を変えたら scripts/snapshot.mjs で重ね合わせを確認すること。
 *
 * 線の並び（上→下）:
 *   1番線 y≈105 下り待避線（2番線の両端から外側へ分岐）
 *   2番線 y≈224 下り本線（直線で通過）
 *   3番線 y≈284 上り待避線（4番線から分岐。両端に 2番線との渡り線、練馬側に引上線）
 *   4番線 y≈402 上り本線（直線で通過）
 *   上側の島式ホーム = 1・2番線、下側の島式ホーム = 3・4番線
 * 線路の種類（下り本線・上り本線・下副線・上副線）は OSM の railway:track_ref と線路の並びで確認した。
 * 番線番号（1〜4番線）は上から順に振った仮の番号で、実際の駅の番号は未確認。速度は推定・仮値。
 *
 * 各ノードの osm は地図（OpenStreetMap）上の位置。分岐点は OSM のノード ID、ホーム端・区間端は
 * 線路名と近くの緯度経度で指定する。変えたら npm run osm:geo で geo.json を作り直す。
 * 実長は OSM の線形から求めるので、配線図の座標（縮尺が一定でない）は長さに影響しない。
 */

/** 参照画像の原点を置く世界座標と倍率 */
export const KI_REF = { x: 1100, y: 0, scale: 3, widthPx: 433, heightPx: 285 } as const;
/** 参照画像のピクセル番号 → 世界座標（ピクセル中心 = +0.5） */
const rx = (px: number) => KI_REF.x + KI_REF.scale * (px + 0.5);
const ry = (px: number) => KI_REF.y + KI_REF.scale * (px + 0.5);

/** 線の Y（世界座標） */
const Y1 = ry(34.5);
const Y2 = ry(74);
const Y3 = ry(94);
const Y4 = ry(133.5);
const Y_SIDING = ry(114);

/** 区間の東西端 */
const X_WEST = 20;
const X_EAST = KI_REF.x + 1360;

/** 配線図 1 単位あたりの仮の実長 [m]。実際の長さは geo.json（OSM）で置き換わる */
const M_PER_UNIT = 0.55;

const g = new GraphBuilder(M_PER_UNIT);

// ---- ときわ台（島式 1 面 2 線）------------------------------------------
const TW_PLAT = { x1: 140, x2: 520 };
g.node('tw_d0', X_WEST, Y3, { osm: { track: 'down-main', near: [35.7581827, 139.6905457] } });
g.node('tw_d1', TW_PLAT.x1, Y3, { osm: { track: 'down-main', near: [35.758443, 139.6899073] } });
g.node('tw_d2', TW_PLAT.x2, Y3, { osm: { track: 'down-main', near: [35.7591351, 139.6877748] }, label: 'ときわ台' });
g.node('tw_u0', X_WEST, Y4, { osm: { track: 'up-main', near: [35.758215, 139.6905699] } });
g.node('tw_u1', TW_PLAT.x1, Y4, { osm: { track: 'up-main', near: [35.7585138, 139.689925] }, label: 'ときわ台' });
g.node('tw_u2', TW_PLAT.x2, Y4, { osm: { track: 'up-main', near: [35.7591909, 139.687777] } });

g.edge('tw_d_appr', 'tw_d0', 'tw_d1', { role: 'main', tags: ['main', 'down'] });
g.edge('tw_1', 'tw_d1', 'tw_d2', {
  role: 'platform',
  stationId: 'tokiwadai',
  tags: ['station:tokiwadai', 'line:1', 'down'],
});
g.edge('tw_u_appr', 'tw_u0', 'tw_u1', { role: 'main', tags: ['main', 'up'] });
g.edge('tw_2', 'tw_u1', 'tw_u2', {
  role: 'platform',
  stationId: 'tokiwadai',
  tags: ['station:tokiwadai', 'line:2', 'up'],
});

// ---- 上板橋（島式 2 面 4 線）--------------------------------------------
// 2番線（下り本線）上の分岐点
g.node('ki_b_w', rx(8), Y2, { osm: { track: 'down-main', near: [35.7624966, 139.6788697] } });
g.node('ki_b_xl', rx(50.5), Y2, { osm: { osmNode: 1962085629 } }); // 3番線への渡り（池袋側）
g.node('ki_b_al', rx(61), Y2, { osm: { osmNode: 1962085647 } }); // 1番線分岐（池袋側）
g.node('ki_b_pe', rx(211), Y2, { osm: { track: 'down-main', near: [35.764049, 139.6751456] } }); // 2番線ホーム川越側端（停止位置）
g.node('ki_b_ar', rx(242.5), Y2, { osm: { osmNode: 1962085699 } }); // 1番線合流（川越側）
g.node('ki_b_xr', rx(253), Y2, { osm: { osmNode: 1962085701 } }); // 3番線への渡り（川越側）
g.node('ki_b_e', X_EAST, Y3, { osm: { track: 'down-main', near: [35.7658718, 139.6710403] } });
// 1番線（下り待避）
g.node('ki_a_w', rx(82), Y1, { osm: { track: 'down-loop', near: [35.7631408, 139.677165] } });
g.node('ki_a_e', rx(221.5), Y1, { osm: { track: 'down-loop', near: [35.7640064, 139.6751189] } });
// 3番線（上り待避）
g.node('ki_c_jw', rx(50.3), Y3, { osm: { track: 'up-loop', near: [35.7628603, 139.6781025] } });
g.node('ki_c_xl', rx(60.5), Y3, { osm: { osmNode: 1962085650 } });
g.node('ki_c_pw', rx(93), Y3, { osm: { track: 'up-loop', near: [35.7631813, 139.6773077] } }); // 3番線ホーム池袋側端（停止位置）
g.node('ki_c_dr', rx(221.3), Y3, { osm: { osmNode: 1962085684 } });
g.node('ki_c_e', rx(264.5), Y3, { osm: { osmNode: 1962085717 } });
g.node('ki_sid_end', rx(392), Y_SIDING, { osm: { osmNode: 1962085743 } });
// 4番線（上り本線）
g.node('ki_d_w', rx(8), Y4, { osm: { track: 'up-main', near: [35.762529, 139.6788911] } });
g.node('ki_d_cl', rx(28.5), Y4, { osm: { osmNode: 1962085627 } });
g.node('ki_d_pw', rx(93), Y4, { osm: { track: 'up-main', near: [35.7632439, 139.6773641] } }); // 4番線ホーム池袋側端（停止位置）
g.node('ki_d_cr', rx(242.5), Y4, { osm: { osmNode: 1962085723 } });
g.node('ki_d_e', X_EAST, Y4, { osm: { track: 'up-main', near: [35.7659081, 139.6710633] } });

const KI = 'kami-itabashi';

// 駅間（ときわ台 → 上板橋）
g.edge('tw_ki_d', 'tw_d2', 'ki_b_w', {
  role: 'main',
  via: [
    { x: KI_REF.x - 100, y: Y3 },
    { x: KI_REF.x - 40, y: Y2 },
  ],
  tags: ['main', 'down'],
});
g.edge('tw_ki_u', 'tw_u2', 'ki_d_w', { role: 'main', tags: ['main', 'up'] });

// 2番線（下り本線）
g.edge('ki_b_1', 'ki_b_w', 'ki_b_xl', { role: 'main', tags: ['main', 'down'] });
g.edge('ki_b_2', 'ki_b_xl', 'ki_b_al', { role: 'main', tags: ['main', 'down'] });
g.edge('ki_2', 'ki_b_al', 'ki_b_pe', {
  role: 'main',
  stationId: KI,
  tags: ['through', `station:${KI}`, 'line:2', 'down'],
});
g.edge('ki_2_e', 'ki_b_pe', 'ki_b_ar', { role: 'main', stationId: KI, tags: ['main', 'down'] });
g.edge('ki_b_3', 'ki_b_ar', 'ki_b_xr', { role: 'main', tags: ['main', 'down'] });
g.edge('ki_b_4', 'ki_b_xr', 'ki_b_e', {
  role: 'main',
  via: [
    { x: rx(414), y: Y2 },
    { x: rx(424), y: Y3 },
  ],
  tags: ['main', 'down'],
});

// 1番線（下り待避）
g.edge('ki_1_w', 'ki_b_al', 'ki_a_w', { role: 'connector', stationId: KI });
g.edge('ki_1', 'ki_a_w', 'ki_a_e', {
  role: 'platform',
  stationId: KI,
  tags: ['wait', `station:${KI}`, 'line:1', 'down'],
});
g.edge('ki_1_e', 'ki_a_e', 'ki_b_ar', { role: 'connector', stationId: KI });

// 4番線（上り本線）
g.edge('ki_d_1', 'ki_d_w', 'ki_d_cl', { role: 'main', tags: ['main', 'up'] });
g.edge('ki_4_w', 'ki_d_cl', 'ki_d_pw', { role: 'main', stationId: KI, tags: ['main', 'up'] });
g.edge('ki_4', 'ki_d_pw', 'ki_d_cr', {
  role: 'main',
  stationId: KI,
  tags: ['through', `station:${KI}`, 'line:4', 'up'],
});
g.edge('ki_d_2', 'ki_d_cr', 'ki_d_e', { role: 'main', tags: ['main', 'up'] });

// 3番線（上り待避）
g.edge('ki_3_w', 'ki_d_cl', 'ki_c_jw', { role: 'connector', stationId: KI });
g.edge('ki_3_a', 'ki_c_jw', 'ki_c_xl', { role: 'connector', stationId: KI });
g.edge('ki_3_b', 'ki_c_xl', 'ki_c_pw', { role: 'connector', stationId: KI });
g.edge('ki_3', 'ki_c_pw', 'ki_c_dr', {
  role: 'platform',
  stationId: KI,
  tags: ['wait', `station:${KI}`, 'line:3', 'up'],
});
g.edge('ki_3_e', 'ki_c_dr', 'ki_d_cr', { role: 'connector', stationId: KI });
g.edge('ki_c_ext', 'ki_c_dr', 'ki_c_e', { role: 'siding', stationId: KI, tags: ['siding'] });

// 渡り線（2番線 ↔ 3番線）
g.edge('ki_x_w', 'ki_b_xl', 'ki_c_xl', {
  role: 'crossover',
  stationId: KI,
  tags: ['crossover'],
});
g.edge('ki_x_e', 'ki_b_xr', 'ki_c_e', {
  role: 'crossover',
  stationId: KI,
  tags: ['crossover'],
});

// 引上線（川越側・行き止まり）
g.edge('ki_sid', 'ki_c_e', 'ki_sid_end', {
  role: 'siding',
  stationId: KI,
  via: [{ x: rx(286), y: Y_SIDING }],
  tags: ['siding'],
});

/**
 * 配線のつながりと配線図上の座標だけを持つグラフ。実長・地図上の線形は
 * tokiwadai-kamiitabashi.geo.json（OSM から生成）を ../index.ts で付ける。
 */
export const tokiwadaiKamiitabashiTopology = g.build();

/** 上板橋ホーム（参照画像の矩形を実測） */
const KI_PLAT_X = { x1: rx(92.5), x2: rx(211) };

export const tokiwadaiKamiitabashiSchematic: SectionSchematic = {
  world: { width: X_EAST + 20, height: 500 },
  stations: [
    {
      id: 'tokiwadai',
      name: 'ときわ台',
      bbox: { x: TW_PLAT.x1 - 20, y: Y3 - 30, w: TW_PLAT.x2 - TW_PLAT.x1 + 40, h: Y4 - Y3 + 60 },
      platforms: [{ x: TW_PLAT.x1 + 20, y: ry(105), w: TW_PLAT.x2 - TW_PLAT.x1 - 40, h: ry(122) - ry(105) }],
      labelAt: { x: (TW_PLAT.x1 + TW_PLAT.x2) / 2, y: 460 },
      trackLabels: [
        { num: 1, x: TW_PLAT.x1 + 10, y: Y3 - 12 },
        { num: 2, x: TW_PLAT.x1 + 10, y: Y4 - 12 },
      ],
    },
    {
      id: KI,
      name: '上板橋',
      bbox: { x: KI_PLAT_X.x1 - 20, y: Y1 - 30, w: KI_PLAT_X.x2 - KI_PLAT_X.x1 + 40, h: Y4 - Y1 + 60 },
      platforms: [
        { x: KI_PLAT_X.x1, y: ry(45), w: KI_PLAT_X.x2 - KI_PLAT_X.x1, h: ry(63) - ry(45) },
        { x: KI_PLAT_X.x1, y: ry(105), w: KI_PLAT_X.x2 - KI_PLAT_X.x1, h: ry(122) - ry(105) },
      ],
      labelAt: { x: (KI_PLAT_X.x1 + KI_PLAT_X.x2) / 2, y: 460 },
      trackLabels: [
        { num: 1, x: KI_PLAT_X.x1 - 6, y: Y1 - 12 },
        { num: 2, x: KI_PLAT_X.x1 - 6, y: Y2 - 12 },
        { num: 3, x: KI_PLAT_X.x1 - 6, y: Y3 - 12 },
        { num: 4, x: KI_PLAT_X.x1 - 6, y: Y4 - 12 },
      ],
    },
  ],
  corridors: {
    down: { y: 270, x1: X_WEST, x2: X_EAST },
    up: { y: 410, x1: X_WEST, x2: X_EAST },
  },
  directionLabels: { left: '池袋方面', right: '川越市方面' },
};
