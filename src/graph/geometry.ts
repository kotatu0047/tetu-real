import type { TrackEdge, TrackGraph, TrackNode } from '../types/graph';

export function edgeEndpoints(
  graph: TrackGraph,
  edge: TrackEdge,
  forward: boolean,
): { start: TrackNode; end: TrackNode } {
  const from = graph.nodes[edge.from];
  const to = graph.nodes[edge.to];
  return forward ? { start: from, end: to } : { start: to, end: from };
}

/** エッジ上の距離 s [0, lengthM] から SVG 座標と接線角 [rad] */
export function pointOnEdge(
  edge: TrackEdge,
  forward: boolean,
  sM: number,
): { x: number; y: number; angle: number } {
  const pts = forward ? edge.polyline : [...edge.polyline].reverse();
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    cum.push(cum[i - 1] + Math.hypot(dx, dy));
  }
  const totalSvg = cum[cum.length - 1];
  const ratio = edge.lengthM > 0 ? sM / edge.lengthM : 0;
  const target = Math.min(Math.max(ratio * totalSvg, 0), totalSvg);

  let i = 1;
  while (i < cum.length && cum[i] < target) i++;
  const i0 = Math.max(0, i - 1);
  const segLen = cum[i0 + 1] - cum[i0] || 1;
  const t = (target - cum[i0]) / segLen;
  const a = pts[i0];
  const b = pts[Math.min(i0 + 1, pts.length - 1)];
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  return { x, y, angle };
}
