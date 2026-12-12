import { buildRoute } from '../../graph/build';
import type { TrainService } from '../../types/timetable';
import type { TrainSpec } from '../../types/train';
// 進路はつながりだけで決まるので、地図データを付ける前のグラフで組み立てる
import { tokiwadaiKamiitabashiTopology as graph } from './sections/tokiwadai-kamiitabashi.graph';

export const tojoTrains = {
  local10: { id: 'local10', name: '10000系 10両', cars: 10, carLengthM: 20, color: '#2f6fde' },
  express10: { id: 'express10', name: '50090系 10両', cars: 10, carLengthM: 20, color: '#d9480f' },
  local8: { id: 'local8', name: '9000系 8両', cars: 8, carLengthM: 20, color: '#2b8a3e' },
} satisfies Record<string, TrainSpec>;

/**
 * デモ用シナリオ（3 列車が同時に走る）:
 *  - 下り普通: ときわ台 1番線を発車し、上板橋 1番線（待避線）で急行を待避
 *  - 下り急行: 区間外から進入し、上板橋 2番線（本線）を通過して普通を追い抜く
 *  - 上り普通: 川越市方から進入し、上板橋 3番線（待避線）・ときわ台 2番線に停車
 */
export const tojoServices: TrainService[] = [
  {
    id: 'down-local',
    name: '下り 普通（上板橋1番線で待避）',
    train: tojoTrains.local10,
    direction: 'down',
    departSec: 0,
    exitRunning: true,
    route: buildRoute(
      graph,
      [
        'tw_d0', 'tw_d1', 'tw_d2',
        'ki_b_w', 'ki_b_xl', 'ki_b_al', 'ki_a_w', 'ki_a_e', 'ki_b_ar', 'ki_b_xr', 'ki_b_e',
      ],
      { tw_d2: 20, ki_a_e: 50 },
    ),
  },
  {
    id: 'down-express',
    name: '下り 急行（上板橋2番線通過）',
    train: tojoTrains.express10,
    direction: 'down',
    departSec: 70,
    entrySpeedKmh: 95,
    exitRunning: true,
    route: buildRoute(graph, [
      'tw_d0', 'tw_d1', 'tw_d2',
      'ki_b_w', 'ki_b_xl', 'ki_b_al', 'ki_b_pe', 'ki_b_ar', 'ki_b_xr', 'ki_b_e',
    ]),
  },
  {
    id: 'up-local',
    name: '上り 普通（上板橋3番線停車）',
    train: tojoTrains.local8,
    direction: 'up',
    departSec: 15,
    entrySpeedKmh: 90,
    exitRunning: true,
    route: buildRoute(
      graph,
      [
        'ki_d_e', 'ki_d_cr', 'ki_c_dr', 'ki_c_pw', 'ki_c_xl', 'ki_c_jw', 'ki_d_cl', 'ki_d_w',
        'tw_u2', 'tw_u1', 'tw_u0',
      ],
      { ki_c_pw: 30, tw_u1: 20 },
    ),
  },
];
