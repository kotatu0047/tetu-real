import { routeVia } from '../../graph/route';
import type { NodeId, TrackGraph } from '../../types/graph';
import type { TrainService } from '../../types/timetable';
import type { TrainSpec } from '../../types/train';

export const tojoTrains = {
  local10: { id: 'local10', name: '10000系 10両', cars: 10, carLengthM: 20, color: '#2f6fde' },
  express10: { id: 'express10', name: '50090系 10両', cars: 10, carLengthM: 20, color: '#d9480f' },
  local8: { id: 'local8', name: '9000系 8両', cars: 8, carLengthM: 20, color: '#2b8a3e' },
  express10b: { id: 'express10b', name: '50000系 10両', cars: 10, carLengthM: 20, color: '#c2255c' },
  metro10: { id: 'metro10', name: '地下鉄直通 10両', cars: 10, carLengthM: 20, color: '#9c6b1f' },
} satisfies Record<string, TrainSpec>;

/** 停車駅の停車秒 */
const LOCAL_DWELL = 20;
const EXPRESS_DWELL = 30;

/** 停車するノードの一覧から、停車秒の表を作る */
const dwell = (nodes: NodeId[], sec: number) => Object.fromEntries(nodes.map((n) => [n, sec]));

/**
 * デモ用のシナリオ（池袋〜志木を 6 列車が走る）。時刻・発着番線・停車駅は想定で、実際のダイヤではない。
 *  - 下り普通: 池袋を発車し各駅に停車。上板橋の下り待避線で下り急行に抜かれる。和光市から先は外側線
 *  - 下り急行: 池袋〜成増は通過。成増・和光市・朝霞台・志木に停車。和光市の先で内側線へ移る
 *  - 地下鉄直通（下り）: 和光市の地下鉄線から内側線を経て外側線へ移り、各駅に停車
 *  - 上り普通: 区間外（柳瀬川方）から進入し各駅に停車。成増の上り待避線で上り急行を先に出す。池袋で終点
 *  - 上り急行: 区間外から内側線で進入。志木・朝霞台・和光市・成増に停車し、池袋で終点
 *  - 地下鉄直通（上り）: 外側線から和光市で地下鉄線へ移り、区間外（地下鉄成増方）へ
 * 停車位置は、下りはホームの川越方の端、上りは池袋方の端（先頭をそこに止める）。
 * routeVia が経由ノードの間を実長の最短（折り返さない）でつなぐ。
 */
export function buildTojoServices(graph: TrackGraph): TrainService[] {
  const downLocalStops = ['ik_2p', 'kp_d2', 'sb_d2', 'oy_d2', 'nk_dm2', 'tw_d2', 'ki_a_e', 'tn_d2', 'sa_d2', 'nr_dm2', 'wk_d2', 'as_do2', 'ad_do2', 'sk_do2'];
  const downExpressStops = ['ik_3p', 'nr_dm2', 'wk_d2', 'ad_di2', 'sk_di2'];
  const metroDownStops = ['wk_ma2', 'as_do2', 'ad_do2', 'sk_do2'];
  const upLocalStops = ['sk_uo1', 'ad_uo1', 'as_uo1', 'wk_u1', 'nr_ul1', 'sa_u1', 'tn_u1', 'ki_d_pw', 'tw_u1', 'nk_um1', 'oy_u1', 'sb_u1', 'kp_u1'];
  const upExpressStops = ['sk_ui1', 'ad_ui1', 'wk_u1', 'nr_um1'];
  const metroUpStops = ['sk_uo1', 'ad_uo1', 'as_uo1', 'wk_mb1'];

  return [
    {
      id: 'down-local',
      name: '下り 普通（上板橋で急行待ち）',
      train: tojoTrains.local10,
      direction: 'down',
      departSec: 0,
      exitRunning: true,
      route: routeVia(
        graph,
        ['ik_2e', 'ik_2p', 'kp_d2', 'sb_d2', 'oy_d2', 'nk_dm2', 'tw_d2', 'ki_a_e', 'tn_d2', 'sa_d2', 'nr_dm2', 'wk_d2', 'wk_sd_oe', 'as_do2', 'ad_do2', 'sk_do2', 'sk_d_end'],
        { ...dwell(downLocalStops, LOCAL_DWELL), ik_2p: 0, ki_a_e: 120 },
      ),
    },
    {
      id: 'down-express',
      name: '下り 急行（上板橋で普通を追い抜く）',
      train: tojoTrains.express10,
      direction: 'down',
      departSec: 330,
      exitRunning: true,
      route: routeVia(
        graph,
        ['ik_3e', 'ik_3p', 'kp_d2', 'nk_dm2', 'ki_b_pe', 'tn_d2', 'nr_dm2', 'wk_d2', 'wk_sd_ie', 'as_di2', 'ad_di2', 'sk_di2', 'sk_d_end'],
        { ...dwell(downExpressStops, EXPRESS_DWELL), ik_3p: 0 },
      ),
    },
    {
      id: 'metro-down',
      name: '地下鉄直通 下り（和光市から各駅）',
      train: tojoTrains.metro10,
      direction: 'down',
      departSec: 300,
      entrySpeedKmh: 60,
      exitRunning: true,
      route: routeVia(
        graph,
        ['wk_ma0', 'wk_ma2', 'wk_sd_iw', 'wk_sd_oe', 'as_do2', 'ad_do2', 'sk_do2', 'sk_d_end'],
        dwell(metroDownStops, LOCAL_DWELL),
      ),
    },
    {
      id: 'up-local',
      name: '上り 普通（成増で急行を先に出す）',
      train: tojoTrains.local8,
      direction: 'up',
      departSec: 0,
      entrySpeedKmh: 80,
      route: routeVia(
        graph,
        ['sk_u_end', 'sk_uo1', 'ad_uo1', 'as_uo1', 'wk_su_oe', 'wk_u1', 'nr_ul1', 'sa_u1', 'tn_u1', 'ki_d_pw', 'tw_u1', 'nk_um1', 'oy_u1', 'sb_u1', 'kp_u1', 'ik_1p', 'ik_1e'],
        { ...dwell(upLocalStops, LOCAL_DWELL), nr_ul1: 220 },
      ),
    },
    {
      id: 'up-express',
      name: '上り 急行（成増で普通を追い抜く）',
      train: tojoTrains.express10b,
      direction: 'up',
      departSec: 120,
      entrySpeedKmh: 95,
      route: routeVia(
        graph,
        ['sk_u_end', 'sk_ui1', 'ad_ui1', 'as_ui1', 'wk_su_ie', 'wk_su_ow', 'wk_u1', 'nr_um1', 'ki_d_pw', 'kp_u1', 'ik_2p', 'ik_2e'],
        dwell(upExpressStops, EXPRESS_DWELL),
      ),
    },
    {
      id: 'metro-up',
      name: '地下鉄直通 上り（和光市から地下鉄へ）',
      train: tojoTrains.metro10,
      direction: 'up',
      departSec: 240,
      entrySpeedKmh: 80,
      exitRunning: true,
      route: routeVia(
        graph,
        ['sk_u_end', 'sk_uo1', 'ad_uo1', 'as_uo1', 'wk_su_oe', 'wk_su_iw', 'wk_mb1', 'wk_mb0'],
        dwell(metroUpStops, LOCAL_DWELL),
      ),
    },
  ];
}
