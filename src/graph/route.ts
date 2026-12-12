import type { EdgeId, NodeId, RoutedEdge, TrackEdge, TrackGraph } from '../types/graph';
import { LocalProjection } from './geo';

/** 進路でこれより大きく向きを変えない（分岐器で折り返さない）[deg] */
const MAX_TURN_DEG = 60;
/** 向きを測るために、ノードからこの距離だけ離れた線形の点を見る [m] */
const PROBE_M = 8;
/** 経路の選び方: 側線は経由ノードで指定したときだけ通るよう重くし、渡り線も少し重くする */
const costOf = (e: TrackEdge) => e.lengthM * (e.role === 'siding' ? 20 : 1) + (e.role === 'crossover' ? 200 : 0);

/** エッジがノード at から出ていく向き [rad]（地図上の線形から測る） */
function leavingHeading(edge: TrackEdge, at: NodeId): number {
  const line = edge.geoLine;
  if (!line || line.length < 2) throw new Error(`${edge.id}: 地図上の線形が無い（applyGeo 後のグラフで使う）`);
  const pts = edge.from === at ? line : [...line].reverse();
  const proj = new LocalProjection(pts[0]);
  let p = proj.toXY(pts[1]);
  for (const c of pts.slice(1)) {
    p = proj.toXY(c);
    if (Math.hypot(p.x, p.y) >= PROBE_M) break;
  }
  return Math.atan2(p.y, p.x);
}

const angDiff = (a: number, b: number) => Math.abs(((a - b + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

/**
 * waypoints を順に通る進路を、実長の最短で組み立てる（側線・渡り線は避ける）。分岐器で折り返す
 * （来た向きと大きく違う向きへ出る）経路は選ばない。dwellAt: ノード → そのノードで停車する秒（そのノードで終わるエッジに付ける）
 */
export function routeVia(graph: TrackGraph, waypoints: NodeId[], dwellAt: Record<NodeId, number> = {}): RoutedEdge[] {
  const byNode = new Map<NodeId, TrackEdge[]>();
  for (const e of Object.values(graph.edges)) {
    byNode.set(e.from, [...(byNode.get(e.from) ?? []), e]);
    byNode.set(e.to, [...(byNode.get(e.to) ?? []), e]);
  }
  const headingCache = new Map<string, number>();
  const heading = (e: TrackEdge, at: NodeId) => {
    const k = `${e.id}@${at}`;
    if (!headingCache.has(k)) headingCache.set(k, leavingHeading(e, at));
    return headingCache.get(k)!;
  };
  const maxTurn = (MAX_TURN_DEG * Math.PI) / 180;
  const other = (e: TrackEdge, n: NodeId) => (e.from === n ? e.to : e.from);

  const route: RoutedEdge[] = [];
  let lastEdge: TrackEdge | null = null;
  for (let w = 0; w + 1 < waypoints.length; w++) {
    const [start, goal] = [waypoints[w], waypoints[w + 1]];
    // 状態 = 最後に通ったエッジと今いるノード
    type State = { node: NodeId; edge: TrackEdge | null };
    const key = (s: State) => `${s.edge?.id ?? ''}>${s.node}`;
    const dist = new Map<string, number>();
    const prev = new Map<string, { state: State; edge: TrackEdge } | null>();
    const init: State = { node: start, edge: lastEdge };
    dist.set(key(init), 0);
    prev.set(key(init), null);
    const open: { d: number; s: State }[] = [{ d: 0, s: init }];
    let found: State | null = null;
    while (open.length) {
      open.sort((a, b) => a.d - b.d);
      const { d, s } = open.shift()!;
      if (d > (dist.get(key(s)) ?? Infinity)) continue;
      if (s.node === goal && s.edge) {
        found = s;
        break;
      }
      for (const e of byNode.get(s.node) ?? []) {
        if (s.edge) {
          if (e.id === s.edge.id) continue;
          const back = heading(s.edge, s.node);
          if (angDiff(heading(e, s.node), back) < Math.PI - maxTurn) continue;
        }
        const next: State = { node: other(e, s.node), edge: e };
        const nd = d + costOf(e);
        if (nd < (dist.get(key(next)) ?? Infinity)) {
          dist.set(key(next), nd);
          prev.set(key(next), { state: s, edge: e });
          open.push({ d: nd, s: next });
        }
      }
    }
    if (!found) throw new Error(`routeVia: ${start} から ${goal} へ折り返さずに行く経路が無い`);
    const leg: RoutedEdge[] = [];
    for (let s: State | undefined = found; s; ) {
      const p = prev.get(key(s));
      if (!p) break;
      leg.unshift({ edgeId: p.edge.id as EdgeId, forward: p.edge.from === p.state.node });
      s = p.state;
    }
    route.push(...leg);
    lastEdge = found.edge;
  }
  const done = new Set<NodeId>();
  for (const re of route) {
    const e = graph.edges[re.edgeId];
    const end = re.forward ? e.to : e.from;
    if (dwellAt[end] != null && !done.has(end)) {
      re.dwellSec = dwellAt[end];
      done.add(end);
    }
  }
  const missing = Object.keys(dwellAt).filter((n) => !done.has(n));
  if (missing.length) throw new Error(`routeVia: 停車するノード ${missing.join(', ')} を通らない`);
  return route;
}
