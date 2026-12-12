import type { SpeedLimitTable } from '../../types/speed';
import estimated from './sections/tokiwadai-kamiitabashi.speeds.json';

/**
 * edgeId → 最高速度 [km/h]。ここに無いエッジは役割ごとの既定値
 * （本線 100 / 分岐器 45 / 渡り線 35 / 側線 25、src/graph/build.ts）を使う。
 *
 * 1. OSM の線形から推定した値（分岐器の番数・カーブ半径。npm run osm:speeds、根拠は docs/speed-estimate.md）
 * 2. 手で決めた値（下の manual）。推定より優先する
 * どちらも目安。前面展望・公式資料で確認できたら manual に書く。
 */
const manual: SpeedLimitTable = {
  // ときわ台付近と駅間（デモ用の仮値）
  tw_1: 95,
  tw_2: 95,
  tw_ki_d: 95,
  tw_ki_u: 95,
};

export const tojoSpeedLimits: SpeedLimitTable = { ...estimated.vmaxKmh, ...manual };
