/** 配線図上の点（分岐・終端・プラットフォーム端など） */
export type NodeId = string;

export interface TrackNode {
  id: NodeId;
  /** 配線図 SVG 座標 */
  x: number;
  y: number;
  /** 地図連携用（任意） */
  lat?: number;
  lon?: number;
  label?: string;
  /** 線路距離標 [m]（池袋起点など、区間マージ用） */
  chainageM?: number;
}

export type EdgeId = string;

export type EdgeRole =
  | 'main'
  | 'platform'
  | 'pass'
  | 'crossover'
  | 'siding'
  | 'connector';

export interface TrackEdge {
  id: EdgeId;
  from: NodeId;
  to: NodeId;
  /** 実長 [m] — 速度積分・N両配置に使用 */
  lengthM: number;
  /** 描画用ポリライン（from→to、中間点含む） */
  polyline: { x: number; y: number }[];
  /** デフォルト上限 [km/h]（speedLimits で上書き可） */
  defaultVmaxKmh?: number;
  /** 番線・側線などのメタ */
  tags?: string[];
  /** この LOD 以上で描画（未指定時は tags から推定） */
  lodMin?: 0 | 1 | 2;
  role?: EdgeRole;
  stationId?: string;
}

export interface TrackGraph {
  nodes: Record<NodeId, TrackNode>;
  edges: Record<EdgeId, TrackEdge>;
}

/** 進行方向付きエッジ通過 */
export interface RoutedEdge {
  edgeId: EdgeId;
  /** true: from→to, false: to→from */
  forward: boolean;
  /** このエッジ終端で停車（秒） */
  dwellSec?: number;
}
