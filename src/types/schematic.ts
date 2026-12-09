/** 描画 LOD（0=概略 … 2=構内詳細） */
export type LodLevel = 0 | 1 | 2;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StationSummary {
  id: string;
  name: string;
  /** L0 アイコン用（世界座標） */
  bbox: Rect;
  /** ホーム（島式・相対式とも矩形で持つ。世界座標） */
  platforms: Rect[];
  /** L1 以上で駅名を描く位置（中心） */
  labelAt: { x: number; y: number };
  /** L2 で描く番線番号 */
  trackLabels?: { num: number; x: number; y: number }[];
}

export interface SchematicWorld {
  width: number;
  height: number;
}

/** L0 の概略線（下り / 上り の 2 本、水平） */
export interface Corridor {
  y: number;
  x1: number;
  x2: number;
}

export interface SectionSchematic {
  world: SchematicWorld;
  stations: StationSummary[];
  corridors: { down: Corridor; up: Corridor };
  directionLabels: { left: string; right: string };
}
