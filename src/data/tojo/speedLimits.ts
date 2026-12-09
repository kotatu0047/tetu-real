import type { SpeedLimitTable } from '../../types/speed';

/**
 * edgeId → 最高速度 [km/h]。ここに無いエッジは役割ごとの既定値
 * （本線 100 / 分岐器 45 / 渡り線 35 / 側線 25、src/graph/build.ts）を使う。
 * 値はデモ用の仮値。前面展望・公式資料で確認して上書きする。
 */
export const tojoSpeedLimits: SpeedLimitTable = {
  tw_1: 95,
  tw_2: 95,
  tw_ki_d: 95,
  tw_ki_u: 95,
  // 上板橋の待避線（ホーム部分）
  ki_1: 65,
  ki_3: 65,
};
