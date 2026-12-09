import type { EdgeId } from './graph';

/** 先頭車端の線路上位置 */
export interface TrainHeadPosition {
  edgeId: EdgeId;
  /** エッジ始端(from)からの距離 [m] */
  sM: number;
  /** 進行方向（RoutedEdge.forward と一致させる） */
  forward: boolean;
}

export interface TrainSpec {
  id: string;
  name: string;
  cars: number;
  /** 1両あたりの長さ [m]（連結部は簡略） */
  carLengthM: number;
  color?: string;
}

export function trainLengthM(spec: TrainSpec): number {
  return spec.cars * spec.carLengthM;
}
