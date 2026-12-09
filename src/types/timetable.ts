import type { RoutedEdge } from './graph';
import type { TrainSpec } from './train';

/** 下り = 池袋から離れる方向（配線図では左→右） */
export type Direction = 'down' | 'up';

/**
 * 1 列車の運転（デモ用のシナリオ）。
 * 停車は route 各要素の dwellSec（そのエッジ終端で停車）で表す。
 */
export interface TrainService {
  id: string;
  name: string;
  train: TrainSpec;
  direction: Direction;
  route: RoutedEdge[];
  /** シナリオ開始からの発車（または進入）時刻 [s] */
  departSec: number;
  /**
   * 指定時: 区間外から経路始端へこの速度で進入する。
   * 未指定: 最初の停車位置（dwellSec を持つ最初のエッジ終端）に停車した状態から出発する。
   */
  entrySpeedKmh?: number;
  /** true: 経路終端を走り抜けて区間外へ出る / false: 終端で停止 */
  exitRunning?: boolean;
}
