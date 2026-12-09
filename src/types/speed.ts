import type { EdgeId } from './graph';

/** 手動整備: エッジ ID → 最高速度 [km/h]（前面展望・気付き・公式資料） */
export type SpeedLimitTable = Record<EdgeId, number>;

export interface KinematicsParams {
  accelMS2: number;
  decelMS2: number;
  /** ジャーク制限 [m/s³]（0 なら台形プロファイル） */
  jerkMS3: number;
}

export const DEFAULT_KINEMATICS: KinematicsParams = {
  accelMS2: 0.75,
  decelMS2: 1.0,
  jerkMS3: 0,
};
