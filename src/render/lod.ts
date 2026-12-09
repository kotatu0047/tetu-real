import type { TrackEdge, TrackGraph } from '../types/graph';
import type { LodLevel } from '../types/schematic';

/** 画面上の拡大率（world → px）でしきい値を判定 */
const LOD_THRESHOLDS = { l1: 0.28, l2: 0.55 } as const;

export function resolveLod(scale: number): LodLevel {
  if (scale < LOD_THRESHOLDS.l1) return 0;
  if (scale < LOD_THRESHOLDS.l2) return 1;
  return 2;
}

export function edgeLodMin(edge: TrackEdge): LodLevel {
  if (edge.lodMin != null) return edge.lodMin;
  if (edge.role === 'crossover' || edge.role === 'siding') return 2;
  return 1;
}

export function filterEdgesForRender(graph: TrackGraph, lod: LodLevel): TrackEdge[] {
  return Object.values(graph.edges).filter((e) => edgeLodMin(e) <= lod);
}
