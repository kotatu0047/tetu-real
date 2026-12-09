import type { TrackGraph } from '../types/graph';
import type { TrainHeadPosition } from '../types/train';
import { pointOnEdge } from '../graph/geometry';

/** 先頭位置から緯度経度を線形補間（ノードに lat/lon がある場合） */
export function headLatLon(
  graph: TrackGraph,
  head: TrainHeadPosition,
): { lat: number; lon: number } | null {
  const edge = graph.edges[head.edgeId];
  const from = graph.nodes[edge.from];
  const to = graph.nodes[edge.to];
  if (
    from.lat == null ||
    from.lon == null ||
    to.lat == null ||
    to.lon == null
  ) {
    return null;
  }
  const t = edge.lengthM > 0 ? head.sM / edge.lengthM : 0;
  const forward = head.forward;
  const a = forward ? { lat: from.lat, lon: from.lon } : { lat: to.lat, lon: to.lon };
  const b = forward ? { lat: to.lat, lon: to.lon } : { lat: from.lat, lon: from.lon };
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
  };
}

/** 配線図 SVG 座標（地図オーバーレイのベース） */
export function headSchematicXY(
  graph: TrackGraph,
  head: TrainHeadPosition,
): { x: number; y: number } {
  const edge = graph.edges[head.edgeId];
  return pointOnEdge(edge, head.forward, head.sM);
}
