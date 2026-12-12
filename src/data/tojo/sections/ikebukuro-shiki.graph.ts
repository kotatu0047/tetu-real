import { LineBuilder } from '../../../graph/lineLayout';
import type { NodeId, OsmAnchor } from '../../../types/graph';

/**
 * 東上線 池袋〜志木 の配線（左 = 池袋方面 / 右 = 川越市方面）。
 *
 * 線路のつながりは OpenStreetMap（OSM）の線路データで確かめ、配線略図（第三者の図。リポジトリには
 * 入れない）と見比べて作った。各ノードは「段」と OSM 上の位置だけを持ち、配線図の横位置は OSM の
 * 距離から自動で決まる（src/graph/lineLayout.ts）。段は 0 = 下り本線、1 = 上り本線が基本。
 *
 *  - 分岐点は OSM のノード ID、ホーム端は OSM のホームの輪郭を線路へ射影した点（way + 緯度経度）
 *  - 線路の種類（本線・待避線・側線）と並びは OSM で確かめたもの。番線番号・発着番線は未確認なので
 *    データには入れていない（タグは down / up / wait などの用途だけ）
 *  - 和光市〜志木の複々線は、外側を外側線、内側を内側線と呼ぶ（どちらが急行線かは未確認）
 *  - 次の線路は省略している（本数が多く、運転には関係が薄い）:
 *      下板橋の留置線の一部（東側の短い側線群）、朝霞の保線用の側線、和光市の検車区の構内、
 *      志木の留置線のはしご（4 本のうち、内側線から直接入る 2 本だけ入れた）
 *
 * ノードの位置を変えたら npm run osm:geo で geo.json を作り直す（速度の推定も npm run osm:speeds）。
 * 下調べには npm run osm:inspect の帯図・分岐点の一覧（snapshots/osm-ikebukuro-shiki/）を使う。
 */

const J = (id: number): OsmAnchor => ({ osmNode: id });
const W = (way: number, lat: number, lon: number): OsmAnchor => ({ way, near: [lat, lon] });
const N = (lat: number, lon: number): OsmAnchor => ({ near: [lat, lon] });

const b = new LineBuilder();

/** 2 線の駅（下り・上り本線の両側か間にホーム） */
function twoTrackStation(
  prefix: string,
  ends: { down: [OsmAnchor, OsmAnchor]; up: [OsmAnchor, OsmAnchor] },
  layout: 'island' | 'side',
): { d: [NodeId, NodeId]; u: [NodeId, NodeId] } {
  const d1 = b.node(`${prefix}_d1`, 0, ends.down[0]);
  const d2 = b.node(`${prefix}_d2`, 0, ends.down[1]);
  const u1 = b.node(`${prefix}_u1`, 1, ends.up[0]);
  const u2 = b.node(`${prefix}_u2`, 1, ends.up[1]);
  b.edge(`${prefix}_d`, d1, d2, { role: 'platform', tags: ['stop', 'down'] });
  b.edge(`${prefix}_u`, u1, u2, { role: 'platform', tags: ['stop', 'up'] });
  if (layout === 'island') {
    b.platform([0.3, 0.7], d1, d2);
  } else {
    b.platform([-0.7, -0.3], d1, d2);
    b.platform([1.3, 1.7], u1, u2);
  }
  return { d: [d1, d2], u: [u1, u2] };
}

const main = (tags: string[] = []) => ({ role: 'main' as const, tags: ['main', ...tags] });

// ---- 池袋（頭端式 3 線）---------------------------------------------------
// 線は OSM の railway:track_ref（3・2・1）の順に上から並べた。ホームは 3 面（OSM の ref は 5・3;4・1;2）
b.station('ikebukuro', '池袋', () => {
  b.node('ik_3e', -1, J(7093646694));
  b.node('ik_3p', -1, N(35.7313575, 139.7111627)); // 車止めから 205 m（10 両の先頭の停止位置の目安）
  b.node('ik_2e', 0, J(7093646695));
  b.node('ik_2p', 0, N(35.7313484, 139.7112253));
  b.node('ik_1e', 1, J(5816912089));
  b.node('ik_1p', 1, N(35.7313217, 139.7112887));
  b.node('ik_x2', 0, J(5816912093)); // 中央の線が下り・上りに分かれる
  b.node('ik_d0', 0, J(5816912092)); // 下り本線の始まり
  b.node('ik_u0', 1, J(1591334534)); // 上り本線の終わり
  b.node('ik_sc_dw', 0, J(12003423224)); // シーサスクロッシング（池袋方）
  b.node('ik_sc_uw', 1, J(12003423223));
  b.node('ik_sc_de', 0, J(12003423221)); // シーサスクロッシング（川越方）
  b.node('ik_sc_ue', 1, J(12003423222));

  for (const t of ['3', '2', '1']) {
    b.edge(`ik_${t}`, `ik_${t}e`, `ik_${t}p`, { role: 'platform', tags: ['stop', 'terminal'] });
  }
  b.edge('ik_3_out', 'ik_3p', 'ik_d0', { role: 'connector' });
  b.edge('ik_2_out', 'ik_2p', 'ik_x2', { role: 'connector' });
  b.edge('ik_1_out', 'ik_1p', 'ik_u0', { role: 'connector' });
  b.edge('ik_x2_d', 'ik_x2', 'ik_d0', { role: 'connector' });
  b.edge('ik_x2_u', 'ik_x2', 'ik_u0', { role: 'connector' });
  b.edge('ik_d_1', 'ik_d0', 'ik_sc_dw', main(['down']));
  b.edge('ik_d_2', 'ik_sc_dw', 'ik_sc_de', main(['down']));
  b.edge('ik_u_1', 'ik_u0', 'ik_sc_uw', main(['up']));
  b.edge('ik_u_2', 'ik_sc_uw', 'ik_sc_ue', main(['up']));
  b.edge('ik_sc_a', 'ik_sc_dw', 'ik_sc_ue', { role: 'crossover', tags: ['crossover'] });
  b.edge('ik_sc_b', 'ik_sc_uw', 'ik_sc_de', { role: 'crossover', tags: ['crossover'] });

  b.platform([-1.7, -1.3], 'ik_3e', 'ik_3p');
  b.platform([-0.7, -0.3], 'ik_3e', 'ik_3p');
  b.platform([0.3, 0.7], 'ik_1e', 'ik_1p');
});

// ---- 北池袋（島式 1 面 2 線）-----------------------------------------------
b.station('kita-ikebukuro', '北池袋', () => {
  twoTrackStation(
    'kp',
    {
      down: [W(759422943, 35.7397024, 139.7161228), W(759422943, 35.7413647, 139.7169534)],
      up: [W(145788950, 35.7396816, 139.7161835), W(145788950, 35.7413408, 139.7170357)],
    },
    'island',
  );
});
b.edge('ik_kp_d', 'ik_sc_de', 'kp_d1', main(['down']));
b.edge('ik_kp_u', 'kp_u1', 'ik_sc_ue', main(['up']));

// ---- 下板橋（相対式 2 面 2 線、川越方に留置線）-------------------------------
b.station('shimo-itabashi', '下板橋', () => {
  twoTrackStation(
    'sb',
    {
      down: [W(182576908, 35.7440534, 139.716671), W(182576908, 35.7454555, 139.7151)],
      up: [W(1565065412, 35.7442094, 139.716615), W(1565065412, 35.7455079, 139.7150604)],
    },
    'side',
  );
  // 留置線（下り本線の北側）。西は上り本線からの渡り線、東は上り本線への渡り線
  b.node('sb_xw_u', 1, J(241817965));
  b.node('sb_xw_d', 0, J(12003423240));
  b.node('sb_ya', 0, J(1929364631)); // 留置線の入口
  b.node('sb_l1', -1, J(1929364644)); // はしご（以下 sb_l4 まで）
  b.node('sb_l2', -2, J(1929364650));
  b.node('sb_l3', -3, J(12003423256));
  b.node('sb_l4', -4, J(1929364636));
  b.node('sb_y2e', -2, J(1929364759));
  b.node('sb_y3e', -3, J(12003423260));
  b.node('sb_y4e', -4, J(12003423263));
  b.node('sb_y5e', -5, J(1929364726));
  b.node('sb_yb', 0, J(1929364820)); // 留置線の出口（下り本線へ）
  b.node('sb_xe_d', 0, J(1929364824));
  b.node('sb_xe_u', 1, J(1929364834));

  b.edge('sb_xw', 'sb_xw_u', 'sb_xw_d', { role: 'crossover', tags: ['crossover'] });
  b.edge('sb_y_in', 'sb_ya', 'sb_l1', { role: 'siding', tags: ['siding'] });
  b.edge('sb_y1', 'sb_l1', 'sb_yb', { role: 'siding', tags: ['siding'], lane: -1 });
  b.edge('sb_l12', 'sb_l1', 'sb_l2', { role: 'siding', tags: ['siding'] });
  b.edge('sb_l23', 'sb_l2', 'sb_l3', { role: 'siding', tags: ['siding'] });
  b.edge('sb_l34', 'sb_l3', 'sb_l4', { role: 'siding', tags: ['siding'] });
  b.edge('sb_y2', 'sb_l2', 'sb_y2e', { role: 'siding', tags: ['siding'] });
  b.edge('sb_y3', 'sb_l3', 'sb_y3e', { role: 'siding', tags: ['siding'] });
  b.edge('sb_y4', 'sb_l4', 'sb_y4e', { role: 'siding', tags: ['siding'] });
  b.edge('sb_y5', 'sb_l4', 'sb_y5e', { role: 'siding', tags: ['siding'] });
  b.edge('sb_xe', 'sb_xe_d', 'sb_xe_u', { role: 'crossover', tags: ['crossover'] });
});
b.edge('kp_sb_d', 'kp_d2', 'sb_d1', main(['down']));
b.edge('kp_sb_u', 'sb_u1', 'kp_u2', main(['up']));
b.edge('sb_d_1', 'sb_d2', 'sb_xw_d', main(['down']));
b.edge('sb_d_2', 'sb_xw_d', 'sb_ya', main(['down']));
b.edge('sb_d_3', 'sb_ya', 'sb_yb', main(['down']));
b.edge('sb_d_4', 'sb_yb', 'sb_xe_d', main(['down']));
b.edge('sb_u_1', 'sb_xw_u', 'sb_u2', main(['up']));
b.edge('sb_u_2', 'sb_xe_u', 'sb_xw_u', main(['up']));

// ---- 大山（相対式 2 面 2 線）-----------------------------------------------
b.station('oyama', '大山', () => {
  twoTrackStation(
    'oy',
    {
      down: [W(182576908, 35.7476893, 139.7041133), W(182576908, 35.7487323, 139.7022854)],
      up: [W(1565065412, 35.7477056, 139.7041762), W(1565065412, 35.7487431, 139.7023286)],
    },
    'side',
  );
});
b.edge('sb_oy_d', 'sb_xe_d', 'oy_d1', main(['down']));
b.edge('sb_oy_u', 'oy_u1', 'sb_xe_u', main(['up']));

// ---- 中板橋（島式 2 面 4 線、待避線は外側）------------------------------------
b.station('naka-itabashi', '中板橋', () => {
  b.node('nk_dw', 0, J(1930057369));
  b.node('nk_de', 0, J(1930057486));
  b.node('nk_uw', 1, J(1930057373));
  b.node('nk_ue', 1, J(1929839004));
  b.node('nk_dm1', 0, W(1565065408, 35.7558623, 139.6952169));
  b.node('nk_dm2', 0, W(1565065408, 35.7568365, 139.6932562));
  b.node('nk_dl1', -1, W(182635672, 35.755794, 139.6951672));
  b.node('nk_dl2', -1, W(182635672, 35.7567985, 139.6932252));
  b.node('nk_um1', 1, W(182635660, 35.7558905, 139.6952365));
  b.node('nk_um2', 1, W(182635660, 35.7568488, 139.6933099));
  b.node('nk_ul1', 2, W(182635676, 35.7559586, 139.69529));
  b.node('nk_ul2', 2, W(182635676, 35.7568882, 139.6933382));
  b.edge('nk_dm_w', 'nk_dw', 'nk_dm1', main(['down']));
  b.edge('nk_dm', 'nk_dm1', 'nk_dm2', { role: 'platform', tags: ['stop', 'through', 'down'] });
  b.edge('nk_dm_e', 'nk_dm2', 'nk_de', main(['down']));
  b.edge('nk_dl_w', 'nk_dw', 'nk_dl1', { role: 'connector' });
  b.edge('nk_dl', 'nk_dl1', 'nk_dl2', { role: 'platform', tags: ['stop', 'wait', 'down'] });
  b.edge('nk_dl_e', 'nk_dl2', 'nk_de', { role: 'connector' });
  b.edge('nk_um_w', 'nk_um1', 'nk_uw', main(['up']));
  b.edge('nk_um', 'nk_um2', 'nk_um1', { role: 'platform', tags: ['stop', 'through', 'up'] });
  b.edge('nk_um_e', 'nk_ue', 'nk_um2', main(['up']));
  b.edge('nk_ul_w', 'nk_ul1', 'nk_uw', { role: 'connector' });
  b.edge('nk_ul', 'nk_ul2', 'nk_ul1', { role: 'platform', tags: ['stop', 'wait', 'up'] });
  b.edge('nk_ul_e', 'nk_ue', 'nk_ul2', { role: 'connector' });
  b.platform([-0.7, -0.3], 'nk_dl1', 'nk_dl2');
  b.platform([1.3, 1.7], 'nk_ul1', 'nk_ul2');
});
b.edge('oy_nk_d', 'oy_d2', 'nk_dw', main(['down']));
b.edge('oy_nk_u', 'nk_uw', 'oy_u2', main(['up']));

// ---- ときわ台（島式 1 面 2 線）---------------------------------------------
b.station('tokiwadai', 'ときわ台', () => {
  twoTrackStation(
    'tw',
    {
      down: [W(1564824625, 35.7584434, 139.6899061), W(1564824625, 35.7591427, 139.6877528)],
      up: [W(198591363, 35.7585094, 139.6899372), W(198591363, 35.7591908, 139.6877773)],
    },
    'island',
  );
});
b.edge('nk_tw_d', 'nk_de', 'tw_d1', main(['down']));
b.edge('nk_tw_u', 'tw_u1', 'nk_ue', main(['up']));

// ---- 上板橋（島式 2 面 4 線、待避線は下り = 外側・上り = 内側、川越方に引上線）---------
// 段: 下り待避線 -2、下り本線 -1、上り待避線 0、上り本線 1、引上線 0.5
b.station('kami-itabashi', '上板橋', () => {
  b.node('ki_b_w', -1, N(35.7624966, 139.6788697));
  b.node('ki_b_xl', -1, J(1962085629)); // 上り待避線への渡り（池袋方）
  b.node('ki_b_al', -1, J(1962085647)); // 下り待避線の分岐（池袋方）
  b.node('ki_b_ps', -1, W(1564824625, 35.763185, 139.6771898)); // 下り本線ホーム池袋方端
  b.node('ki_b_pe', -1, N(35.764049, 139.6751456)); // 下り本線ホーム川越方端
  b.node('ki_b_ar', -1, J(1962085699)); // 下り待避線の合流（川越方）
  b.node('ki_b_xr', -1, J(1962085701)); // 引上線への渡り（川越方）
  b.node('ki_a_w', -2, N(35.7631408, 139.677165));
  b.node('ki_a_e', -2, N(35.7640064, 139.6751189));
  b.node('ki_c_jw', 0, N(35.7628603, 139.6781025));
  b.node('ki_c_xl', 0, J(1962085650));
  b.node('ki_c_pw', 0, N(35.7631813, 139.6773077)); // 上り待避線ホーム池袋方端
  b.node('ki_c_dr', 0, J(1962085684));
  b.node('ki_c_e', 0, J(1962085717));
  b.node('ki_sid_end', 0.5, J(1962085743));
  b.node('ki_d_w', 1, N(35.762529, 139.6788911));
  b.node('ki_d_cl', 1, J(1962085627));
  b.node('ki_d_pw', 1, N(35.7632439, 139.6773641)); // 上り本線ホーム池袋方端
  b.node('ki_d_pe', 1, W(198591363, 35.7641261, 139.6753403)); // 上り本線ホーム川越方端
  b.node('ki_d_cr', 1, J(1962085723));

  b.edge('ki_b_1', 'ki_b_w', 'ki_b_xl', main(['down']));
  b.edge('ki_b_2', 'ki_b_xl', 'ki_b_al', main(['down']));
  b.edge('ki_b_3', 'ki_b_al', 'ki_b_ps', main(['down']));
  b.edge('ki_2', 'ki_b_ps', 'ki_b_pe', { role: 'platform', tags: ['stop', 'through', 'down'] });
  b.edge('ki_2_e', 'ki_b_pe', 'ki_b_ar', main(['down']));
  b.edge('ki_b_4', 'ki_b_ar', 'ki_b_xr', main(['down']));
  b.edge('ki_1_w', 'ki_b_al', 'ki_a_w', { role: 'connector' });
  b.edge('ki_1', 'ki_a_w', 'ki_a_e', { role: 'platform', tags: ['stop', 'wait', 'down'] });
  b.edge('ki_1_e', 'ki_a_e', 'ki_b_ar', { role: 'connector' });
  b.edge('ki_d_1', 'ki_d_cl', 'ki_d_w', main(['up']));
  b.edge('ki_4_w', 'ki_d_pw', 'ki_d_cl', main(['up']));
  b.edge('ki_4', 'ki_d_pe', 'ki_d_pw', { role: 'platform', tags: ['stop', 'through', 'up'] });
  b.edge('ki_4_e', 'ki_d_cr', 'ki_d_pe', main(['up']));
  b.edge('ki_3_w', 'ki_c_jw', 'ki_d_cl', { role: 'connector' });
  b.edge('ki_3_a', 'ki_c_xl', 'ki_c_jw', { role: 'connector' });
  b.edge('ki_3_b', 'ki_c_pw', 'ki_c_xl', { role: 'connector' });
  b.edge('ki_3', 'ki_c_dr', 'ki_c_pw', { role: 'platform', tags: ['stop', 'wait', 'up'] });
  b.edge('ki_3_e', 'ki_d_cr', 'ki_c_dr', { role: 'connector' });
  b.edge('ki_c_ext', 'ki_c_dr', 'ki_c_e', { role: 'siding', tags: ['siding'] });
  b.edge('ki_x_w', 'ki_b_xl', 'ki_c_xl', { role: 'crossover', tags: ['crossover'] });
  b.edge('ki_x_e', 'ki_b_xr', 'ki_c_e', { role: 'crossover', tags: ['crossover'] });
  b.edge('ki_sid', 'ki_c_e', 'ki_sid_end', { role: 'siding', tags: ['siding'] });
  b.platform([-1.7, -1.3], 'ki_a_w', 'ki_a_e');
  b.platform([0.3, 0.7], 'ki_c_pw', 'ki_d_pe');
});
b.edge('tw_ki_d', 'tw_d2', 'ki_b_w', { ...main(['down']), bend: 'to' });
b.edge('tw_ki_u', 'ki_d_w', 'tw_u2', main(['up']));

// ---- 東武練馬（相対式 2 面 2 線）--------------------------------------------
b.station('tobu-nerima', '東武練馬', () => {
  twoTrackStation(
    'tn',
    {
      down: [W(1564824625, 35.7683807, 139.6641138), W(1564824625, 35.7687263, 139.661661)],
      up: [W(198591363, 35.7684241, 139.664063), W(198591363, 35.7687583, 139.6616711)],
    },
    'side',
  );
});
b.edge('ki_tn_d', 'ki_b_xr', 'tn_d1', { ...main(['down']), bend: 'to' });
b.edge('ki_tn_u', 'tn_u1', 'ki_d_cr', main(['up']));

// ---- 下赤塚（相対式 2 面 2 線）--------------------------------------------
b.station('shimo-akatsuka', '下赤塚', () => {
  twoTrackStation(
    'sa',
    {
      down: [W(1564824625, 35.7702857, 139.6453499), W(1564824625, 35.7711414, 139.6432754)],
      up: [W(198591363, 35.7703272, 139.6453226), W(198591363, 35.771232, 139.6431651)],
    },
    'side',
  );
});
b.edge('tn_sa_d', 'tn_d2', 'sa_d1', main(['down']));
b.edge('tn_sa_u', 'sa_u1', 'tn_u2', main(['up']));

// ---- 成増（島式 2 面 4 線、待避線は外側。両方に本線どうしの渡り線、川越方に引上線）---------
b.station('narimasu', '成増', () => {
  b.node('nr_xw_d', 0, J(13596641317));
  b.node('nr_xw_u', 1, J(13596641316));
  b.node('nr_dw', 0, J(2087120306));
  b.node('nr_uw', 1, J(2087120307));
  b.node('nr_dm1', 0, W(198591364, 35.7769372, 139.6338734));
  b.node('nr_dm2', 0, W(198591364, 35.7781325, 139.6321072));
  b.node('nr_dl1', -1, W(198591368, 35.776892, 139.6338304));
  b.node('nr_dl2', -1, W(198591368, 35.7780654, 139.6320357));
  b.node('nr_um1', 1, W(1565065393, 35.7769522, 139.6339179));
  b.node('nr_um2', 1, W(1565065393, 35.778161, 139.6321284));
  b.node('nr_ul1', 2, W(198591373, 35.7769901, 139.6339622));
  b.node('nr_ul2', 2, W(198591373, 35.7782107, 139.6321725));
  b.node('nr_xe_u', 1, J(2087120365));
  b.node('nr_xe_d', 0, J(2087120370));
  b.node('nr_de', 0, J(2087120371));
  b.node('nr_ue', 1, J(2087120372));
  b.node('nr_sid', 0, J(2087120373));
  b.node('nr_sid_end', -1, J(2088359885));

  b.edge('nr_d_1', 'nr_xw_d', 'nr_dw', main(['down']));
  b.edge('nr_dm_w', 'nr_dw', 'nr_dm1', main(['down']));
  b.edge('nr_dm', 'nr_dm1', 'nr_dm2', { role: 'platform', tags: ['stop', 'through', 'down'] });
  b.edge('nr_dm_e', 'nr_dm2', 'nr_xe_d', main(['down']));
  b.edge('nr_d_2', 'nr_xe_d', 'nr_de', main(['down']));
  b.edge('nr_d_3', 'nr_de', 'nr_sid', main(['down']));
  b.edge('nr_dl_w', 'nr_dw', 'nr_dl1', { role: 'connector' });
  b.edge('nr_dl', 'nr_dl1', 'nr_dl2', { role: 'platform', tags: ['stop', 'wait', 'down'] });
  b.edge('nr_dl_e', 'nr_dl2', 'nr_de', { role: 'connector' });
  b.edge('nr_u_1', 'nr_uw', 'nr_xw_u', main(['up']));
  b.edge('nr_um_w', 'nr_um1', 'nr_uw', main(['up']));
  b.edge('nr_um', 'nr_um2', 'nr_um1', { role: 'platform', tags: ['stop', 'through', 'up'] });
  b.edge('nr_um_e', 'nr_xe_u', 'nr_um2', main(['up']));
  b.edge('nr_u_2', 'nr_ue', 'nr_xe_u', main(['up']));
  b.edge('nr_ul_w', 'nr_ul1', 'nr_uw', { role: 'connector' });
  b.edge('nr_ul', 'nr_ul2', 'nr_ul1', { role: 'platform', tags: ['stop', 'wait', 'up'] });
  b.edge('nr_ul_e', 'nr_ue', 'nr_ul2', { role: 'connector' });
  b.edge('nr_xw', 'nr_xw_d', 'nr_xw_u', { role: 'crossover', tags: ['crossover'] });
  b.edge('nr_xe', 'nr_xe_u', 'nr_xe_d', { role: 'crossover', tags: ['crossover'] });
  b.edge('nr_sid_1', 'nr_sid', 'nr_sid_end', { role: 'siding', tags: ['siding'] });
  b.platform([-0.7, -0.3], 'nr_dl1', 'nr_dl2');
  b.platform([1.3, 1.7], 'nr_ul1', 'nr_ul2');
});
b.edge('sa_nr_d', 'sa_d2', 'nr_xw_d', main(['down']));
b.edge('sa_nr_u', 'nr_xw_u', 'sa_u2', main(['up']));

// ---- 和光市（島式 2 面 4 線。内側 2 線は東京メトロ有楽町線・副都心線）-------------
// 段: 東上線下り -1、メトロ 0・1、東上線上り 2。川越方で、メトロの線が複々線の内側線につながる。
// 西側のメトロの線は上（北側）から来て東上線下りと立体交差する（配線図では交差して描く）
b.station('wakoshi', '和光市', () => {
  b.node('wk_d1', -1, W(1565444283, 35.7876982, 139.6140986));
  b.node('wk_d2', -1, W(1565444283, 35.7886156, 139.6118989));
  b.node('wk_u1', 2, W(724052059, 35.7879462, 139.6141605));
  b.node('wk_u2', 2, W(724052059, 35.7888175, 139.6120463));
  b.node('wk_ma0', -2.6, W(198609125, 35.786309, 139.6177576)); // 区間端（地下鉄成増方）
  b.node('wk_mb0', -2.1, W(198609129, 35.786339, 139.617772));
  b.node('wk_ma1', 0, W(198609104, 35.7878234, 139.614065));
  b.node('wk_ma2', 0, W(848345205, 35.7886156, 139.6118989));
  b.node('wk_mb1', 1, W(198609110, 35.7878547, 139.6140802));
  b.node('wk_mb2', 1, W(832954140, 35.7888175, 139.6120463));
  b.node('wk_ma_j', 0, J(2087224616)); // 内側線（下り）と検車区への分かれ
  b.node('wk_mb_j', 1, J(2087224619));
  b.node('wk_depot_a', 0.35, J(2087224725)); // 区間端（和光検車区方）
  b.node('wk_depot_b', 0.65, J(2087224727));
  // 外側線・内側線のシーサスクロッシング
  b.node('wk_sd_ow', -1, J(2087224729));
  b.node('wk_sd_iw', 0, J(2087224737));
  b.node('wk_sd_oe', -1, J(2087224771));
  b.node('wk_sd_ie', 0, J(2087224778));
  b.node('wk_su_iw', 1, J(2087224747));
  b.node('wk_su_ow', 2, J(2087224751));
  b.node('wk_su_ie', 1, J(2087224799));
  b.node('wk_su_oe', 2, J(2087224805));

  b.edge('wk_d', 'wk_d1', 'wk_d2', { role: 'platform', tags: ['stop', 'down'] });
  b.edge('wk_d_e', 'wk_d2', 'wk_sd_ow', main(['down']));
  b.edge('wk_u', 'wk_u2', 'wk_u1', { role: 'platform', tags: ['stop', 'up'] });
  b.edge('wk_u_e', 'wk_su_ow', 'wk_u2', main(['up']));
  b.edge('wk_ma_in', 'wk_ma0', 'wk_ma1', { role: 'main', tags: ['metro', 'down'], bend: 'to' });
  b.edge('wk_ma', 'wk_ma1', 'wk_ma2', { role: 'platform', tags: ['stop', 'metro', 'down'] });
  b.edge('wk_ma_e', 'wk_ma2', 'wk_ma_j', { role: 'main', tags: ['metro', 'down'] });
  b.edge('wk_mb_in', 'wk_mb1', 'wk_mb0', { role: 'main', tags: ['metro', 'up'], bend: 'from' });
  b.edge('wk_mb', 'wk_mb2', 'wk_mb1', { role: 'platform', tags: ['stop', 'metro', 'up'] });
  b.edge('wk_mb_e', 'wk_mb_j', 'wk_mb2', { role: 'main', tags: ['metro', 'up'] });
  b.edge('wk_depot_la', 'wk_ma_j', 'wk_depot_a', { role: 'siding', tags: ['siding', 'continues'] });
  b.edge('wk_depot_lb', 'wk_mb_j', 'wk_depot_b', { role: 'siding', tags: ['siding', 'continues'] });
  b.edge('wk_di', 'wk_ma_j', 'wk_sd_iw', main(['down', 'inner']));
  b.edge('wk_ui', 'wk_su_iw', 'wk_mb_j', main(['up', 'inner']));
  b.edge('wk_sd_o', 'wk_sd_ow', 'wk_sd_oe', main(['down', 'outer']));
  b.edge('wk_sd_i', 'wk_sd_iw', 'wk_sd_ie', main(['down', 'inner']));
  b.edge('wk_su_o', 'wk_su_oe', 'wk_su_ow', main(['up', 'outer']));
  b.edge('wk_su_i', 'wk_su_ie', 'wk_su_iw', main(['up', 'inner']));
  b.edge('wk_sd_x1', 'wk_sd_ow', 'wk_sd_ie', { role: 'crossover', tags: ['crossover'] });
  b.edge('wk_sd_x2', 'wk_sd_iw', 'wk_sd_oe', { role: 'crossover', tags: ['crossover'] });
  b.edge('wk_su_x1', 'wk_su_iw', 'wk_su_oe', { role: 'crossover', tags: ['crossover'] });
  b.edge('wk_su_x2', 'wk_su_ow', 'wk_su_ie', { role: 'crossover', tags: ['crossover'] });
  b.platform([-0.7, -0.3], 'wk_d1', 'wk_d2');
  b.platform([1.3, 1.7], 'wk_u1', 'wk_u2');
});
b.edge('nr_wk_d', 'nr_sid', 'wk_d1', { ...main(['down']), bend: 'to' });
b.edge('nr_wk_u', 'wk_u1', 'nr_ue', { ...main(['up']), bend: 'from' });

// ---- 朝霞（島式 2 面 4 線。外側線・内側線の両方にホーム）---------------------------
b.station('asaka', '朝霞', () => {
  b.node('as_do1', -1, W(198609034, 35.7960018, 139.6003738));
  b.node('as_do2', -1, W(198609034, 35.7979184, 139.5998498));
  b.node('as_di1', 0, W(198609116, 35.7960273, 139.6004937));
  b.node('as_di2', 0, W(198609116, 35.7979326, 139.5999383));
  b.node('as_ui1', 1, W(683094474, 35.7960354, 139.600544));
  b.node('as_ui2', 1, W(683094474, 35.7979406, 139.5999874));
  b.node('as_uo1', 2, W(683094464, 35.7960508, 139.6006341));
  b.node('as_uo2', 2, W(683094464, 35.7979616, 139.6000823));
  b.node('as_x_u', 1, J(13595646182)); // 内側線どうしの渡り線
  b.node('as_x_d', 0, J(13595646179));
  b.edge('as_do', 'as_do1', 'as_do2', { role: 'platform', tags: ['stop', 'down', 'outer'] });
  b.edge('as_di', 'as_di1', 'as_di2', { role: 'platform', tags: ['stop', 'down', 'inner'] });
  b.edge('as_ui', 'as_ui2', 'as_ui1', { role: 'platform', tags: ['stop', 'up', 'inner'] });
  b.edge('as_uo', 'as_uo2', 'as_uo1', { role: 'platform', tags: ['stop', 'up', 'outer'] });
  b.edge('as_x', 'as_x_u', 'as_x_d', { role: 'crossover', tags: ['crossover'] });
  b.edge('as_di_e', 'as_di2', 'as_x_d', main(['down', 'inner']));
  b.edge('as_ui_e', 'as_x_u', 'as_ui2', main(['up', 'inner']));
  b.platform([-0.7, -0.3], 'as_do1', 'as_do2');
  b.platform([1.3, 1.7], 'as_uo1', 'as_uo2');
});
b.edge('wk_as_do', 'wk_sd_oe', 'as_do1', main(['down', 'outer']));
b.edge('wk_as_di', 'wk_sd_ie', 'as_di1', main(['down', 'inner']));
b.edge('wk_as_ui', 'as_ui1', 'wk_su_ie', main(['up', 'inner']));
b.edge('wk_as_uo', 'as_uo1', 'wk_su_oe', main(['up', 'outer']));

// ---- 朝霞台（島式 2 面 4 線）---------------------------------------------
b.station('asakadai', '朝霞台', () => {
  b.node('ad_do1', -1, W(683094457, 35.8138896, 139.587857));
  b.node('ad_do2', -1, W(683094457, 35.815061, 139.5860427));
  b.node('ad_di1', 0, W(217123759, 35.8139486, 139.5879131));
  b.node('ad_di2', 0, W(217123759, 35.8151331, 139.5861148));
  b.node('ad_ui1', 1, W(217123760, 35.8139829, 139.5879411));
  b.node('ad_ui2', 1, W(217123760, 35.8151688, 139.5861383));
  b.node('ad_uo1', 2, W(189838972, 35.8140414, 139.5880028));
  b.node('ad_uo2', 2, W(189838972, 35.815247, 139.5862135));
  b.edge('ad_do', 'ad_do1', 'ad_do2', { role: 'platform', tags: ['stop', 'down', 'outer'] });
  b.edge('ad_di', 'ad_di1', 'ad_di2', { role: 'platform', tags: ['stop', 'down', 'inner'] });
  b.edge('ad_ui', 'ad_ui2', 'ad_ui1', { role: 'platform', tags: ['stop', 'up', 'inner'] });
  b.edge('ad_uo', 'ad_uo2', 'ad_uo1', { role: 'platform', tags: ['stop', 'up', 'outer'] });
  b.platform([-0.7, -0.3], 'ad_do1', 'ad_do2');
  b.platform([1.3, 1.7], 'ad_uo1', 'ad_uo2');
});
b.edge('as_ad_do', 'as_do2', 'ad_do1', main(['down', 'outer']));
b.edge('as_ad_di', 'as_x_d', 'ad_di1', main(['down', 'inner']));
b.edge('as_ad_ui', 'ad_ui1', 'as_x_u', main(['up', 'inner']));
b.edge('as_ad_uo', 'ad_uo1', 'as_uo2', main(['up', 'outer']));

// ---- 志木（島式 2 面 4 線。池袋方にシーサスクロッシング、川越方で複々線が終わる）-----------
b.station('shiki', '志木', () => {
  // シーサスクロッシング（池袋方）
  b.node('sk_sd_ow', -1, J(2264291610));
  b.node('sk_sd_iw', 0, J(2264291616));
  b.node('sk_sd_oe', -1, J(2264291618));
  b.node('sk_sd_ie', 0, J(7179125323));
  b.node('sk_su_iw', 1, J(7179125322));
  b.node('sk_su_ow', 2, J(7179125321));
  b.node('sk_su_ie', 1, J(2264291617));
  b.node('sk_su_oe', 2, J(2264291619));
  // ホーム
  b.node('sk_do1', -1, W(1136699943, 35.8213939, 139.5762656));
  b.node('sk_do2', -1, W(1136699943, 35.8225381, 139.574453));
  b.node('sk_di1', 0, W(217123759, 35.8214669, 139.5763358));
  b.node('sk_di2', 0, W(217123759, 35.8226168, 139.5745293));
  b.node('sk_ui1', 1, W(217123760, 35.8214891, 139.5763623));
  b.node('sk_ui2', 1, W(217123760, 35.8226401, 139.5745567));
  b.node('sk_uo1', 2, W(1136699940, 35.8215887, 139.5764548));
  b.node('sk_uo2', 2, W(1136699940, 35.8227381, 139.5746493));
  // 側線: 上り外側線の南側（池袋方）、下り外側線の北側（2 本）
  b.node('sk_s1_j', 2, J(10703411936));
  b.node('sk_s1_e', 2.6, J(10703411933));
  b.node('sk_n_j', -1, J(7179125354));
  b.node('sk_n_s', -1.6, J(7179125349));
  b.node('sk_n1_e', -1.6, J(7179125353));
  b.node('sk_n2_e', -2.2, J(7179125351));
  // 川越方: 内側線から留置線（2 本を入れた）、内側線が外側線に合流
  b.node('sk_r1_j', 0, J(2264310088));
  b.node('sk_r1_e', 0.35, J(7179125344));
  b.node('sk_r2_j', 1, J(7179125339));
  b.node('sk_r2_e', 0.65, J(7179125337));
  b.node('sk_dm', -1, J(2264310091)); // 下り: 内側線が外側線に合流
  b.node('sk_um', 2, J(2264310089)); // 上り: 内側線が外側線から分かれる
  b.node('sk_d_end', -1, W(724052062, 35.8262209, 139.5691264)); // 区間端（柳瀬川方）
  b.node('sk_u_end', 2, W(724052061, 35.826246, 139.5691555));

  b.edge('sk_sd_o', 'sk_sd_ow', 'sk_sd_oe', main(['down', 'outer']));
  b.edge('sk_sd_i', 'sk_sd_iw', 'sk_sd_ie', main(['down', 'inner']));
  b.edge('sk_su_i', 'sk_su_ie', 'sk_su_iw', main(['up', 'inner']));
  b.edge('sk_su_o', 'sk_su_oe', 'sk_su_ow', main(['up', 'outer']));
  b.edge('sk_sd_x1', 'sk_sd_ow', 'sk_sd_ie', { role: 'crossover', tags: ['crossover'] });
  b.edge('sk_sd_x2', 'sk_sd_iw', 'sk_sd_oe', { role: 'crossover', tags: ['crossover'] });
  b.edge('sk_su_x1', 'sk_su_iw', 'sk_su_oe', { role: 'crossover', tags: ['crossover'] });
  b.edge('sk_su_x2', 'sk_su_ow', 'sk_su_ie', { role: 'crossover', tags: ['crossover'] });

  b.edge('sk_do_w', 'sk_sd_oe', 'sk_do1', main(['down', 'outer']));
  b.edge('sk_do', 'sk_do1', 'sk_do2', { role: 'platform', tags: ['stop', 'down', 'outer'] });
  b.edge('sk_do_e', 'sk_do2', 'sk_n_j', main(['down', 'outer']));
  b.edge('sk_do_e2', 'sk_n_j', 'sk_dm', main(['down', 'outer']));
  b.edge('sk_di_w', 'sk_sd_ie', 'sk_di1', main(['down', 'inner']));
  b.edge('sk_di', 'sk_di1', 'sk_di2', { role: 'platform', tags: ['stop', 'down', 'inner'] });
  b.edge('sk_di_e', 'sk_di2', 'sk_r1_j', main(['down', 'inner']));
  b.edge('sk_di_e2', 'sk_r1_j', 'sk_dm', { ...main(['down', 'inner']), bend: 'to' });
  b.edge('sk_ui_w', 'sk_ui1', 'sk_su_ie', main(['up', 'inner']));
  b.edge('sk_ui', 'sk_ui2', 'sk_ui1', { role: 'platform', tags: ['stop', 'up', 'inner'] });
  b.edge('sk_ui_e', 'sk_r2_j', 'sk_ui2', main(['up', 'inner']));
  b.edge('sk_ui_e2', 'sk_um', 'sk_r2_j', { ...main(['up', 'inner']), bend: 'from' });
  b.edge('sk_uo_w', 'sk_s1_j', 'sk_su_oe', main(['up', 'outer']));
  b.edge('sk_uo_w2', 'sk_uo1', 'sk_s1_j', main(['up', 'outer']));
  b.edge('sk_uo', 'sk_uo2', 'sk_uo1', { role: 'platform', tags: ['stop', 'up', 'outer'] });
  b.edge('sk_uo_e', 'sk_um', 'sk_uo2', main(['up', 'outer']));
  b.edge('sk_d_out', 'sk_dm', 'sk_d_end', main(['down']));
  b.edge('sk_u_in', 'sk_u_end', 'sk_um', main(['up']));

  b.edge('sk_s1', 'sk_s1_j', 'sk_s1_e', { role: 'siding', tags: ['siding'] });
  b.edge('sk_n0', 'sk_n_j', 'sk_n_s', { role: 'siding', tags: ['siding'] });
  b.edge('sk_n1', 'sk_n_s', 'sk_n1_e', { role: 'siding', tags: ['siding'] });
  b.edge('sk_n2', 'sk_n_s', 'sk_n2_e', { role: 'siding', tags: ['siding'] });
  b.edge('sk_r1', 'sk_r1_j', 'sk_r1_e', { role: 'siding', tags: ['siding'] });
  b.edge('sk_r2', 'sk_r2_j', 'sk_r2_e', { role: 'siding', tags: ['siding'] });
  b.platform([-0.7, -0.3], 'sk_do1', 'sk_do2');
  b.platform([1.3, 1.7], 'sk_uo1', 'sk_uo2');
});
b.edge('ad_sk_do', 'ad_do2', 'sk_sd_ow', main(['down', 'outer']));
b.edge('ad_sk_di', 'ad_di2', 'sk_sd_iw', main(['down', 'inner']));
b.edge('ad_sk_ui', 'sk_su_iw', 'ad_ui2', main(['up', 'inner']));
b.edge('ad_sk_uo', 'sk_su_ow', 'ad_uo2', main(['up', 'outer']));

/** つながりと段だけのグラフ（実長・地図上の線形は ikebukuro-shiki.geo.json を ../index.ts で付ける） */
export const ikebukuroShikiLine = b.build();
export const ikebukuroShikiTopology = ikebukuroShikiLine.graph;

/** 配線図の横位置の基準にする進路（池袋 3 番目の線から下り本線・下り外側線を通って志木の先まで） */
export const ikebukuroShikiReference: NodeId[] = [
  'ik_3e', 'ik_3p', 'ik_d0', 'ik_sc_dw', 'ik_sc_de',
  'kp_d1', 'kp_d2', 'sb_d1', 'sb_d2', 'sb_xw_d', 'sb_ya', 'sb_yb', 'sb_xe_d',
  'oy_d1', 'oy_d2', 'nk_dw', 'nk_dm1', 'nk_dm2', 'nk_de', 'tw_d1', 'tw_d2',
  'ki_b_w', 'ki_b_xl', 'ki_b_al', 'ki_b_ps', 'ki_b_pe', 'ki_b_ar', 'ki_b_xr',
  'tn_d1', 'tn_d2', 'sa_d1', 'sa_d2', 'nr_xw_d', 'nr_dw', 'nr_dm1', 'nr_dm2', 'nr_xe_d', 'nr_de', 'nr_sid',
  'wk_d1', 'wk_d2', 'wk_sd_ow', 'wk_sd_oe', 'as_do1', 'as_do2', 'ad_do1', 'ad_do2',
  'sk_sd_ow', 'sk_sd_oe', 'sk_do1', 'sk_do2', 'sk_n_j', 'sk_dm', 'sk_d_end',
];
