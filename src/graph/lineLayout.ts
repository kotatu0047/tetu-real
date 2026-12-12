import type {
  EdgeRole,
  LatLon,
  NodeId,
  OsmAnchor,
  TrackEdge,
  TrackGraph,
  TrackNode,
} from '../types/graph';
import type { Rect, SectionSchematic, StationSummary } from '../types/schematic';
import { ROLE_LOD_MIN, ROLE_VMAX_KMH, validateGraph, type Pt } from './build';
import { LocalProjection } from './geo';

/**
 * 路線全体の配線図を、ノードの「段（lane）」と OSM 上の位置だけから組み立てる。
 *
 *  - 横位置 x: 線路に沿った距離（基準の進路に射影した位置）から決める。駅の範囲は広げ、駅間は縮める
 *  - 縦位置 y: ノードごとに指定する段。0 = 下り本線、1 = 上り本線を基本に、待避線などを上下に置く
 *    （小数も使える。上が小さい = 池袋から見て左 = 下り側）
 *  - エッジの折れ線: 両端の段が違うときは、分岐器の側で斜めに振ってから水平に進む
 *
 * x は地図データ（applyGeo の後）が無いと決まらないので、組み立ては 2 段階:
 *   1. LineBuilder.build() … つながりと段だけのグラフ（進路の組み立て・build-geo.mjs 用）
 *   2. layoutLine() … geo.json を付けたグラフから配線図の座標と駅の図形を作る
 */

/** 段の間隔（世界座標） */
export const LANE_PX = 56;

export interface LineEdgeOpts {
  role: EdgeRole;
  stationId?: string;
  tags?: string[];
  /** 水平に進む段。省略時は両端の段と分岐の向きから決める */
  lane?: number;
  /** 段が違うとき、どちらの端で斜めに振るか（省略時は分岐器の側。両端とも分岐器なら直線） */
  bend?: 'from' | 'to' | 'straight';
  vmaxKmh?: number;
}

export interface LinePlatform {
  stationId: string;
  /** ホームの上端・下端の段 */
  lanes: [number, number];
  /** 横の範囲を決めるノード（ホームに沿う線路のホーム端） */
  from: NodeId;
  to: NodeId;
}

export interface LineStation {
  id: string;
  name: string;
}

interface EdgeLayout {
  lane?: number;
  bend?: 'from' | 'to' | 'straight';
}

export interface LineTopology {
  /** つながりだけのグラフ（x は 0、y は段、長さは仮の 1 m） */
  graph: TrackGraph;
  lanes: Record<NodeId, number>;
  nodeStation: Record<NodeId, string>;
  edgeLayout: Record<string, EdgeLayout>;
  stations: LineStation[];
  platforms: LinePlatform[];
}

export class LineBuilder {
  private readonly nodes: Record<NodeId, TrackNode> = {};
  private readonly edges: Record<string, TrackEdge> = {};
  private readonly lanes: Record<NodeId, number> = {};
  private readonly nodeStation: Record<NodeId, string> = {};
  private readonly edgeLayout: Record<string, EdgeLayout> = {};
  private readonly stations: LineStation[] = [];
  private readonly platforms: LinePlatform[] = [];
  private current: string | null = null;

  /** fn の中で作ったノードを駅 id に属させる（配線図で駅の範囲を広げて描く） */
  station(id: string, name: string, fn: () => void): void {
    this.stations.push({ id, name });
    this.current = id;
    fn();
    this.current = null;
  }

  node(id: NodeId, lane: number, osm: OsmAnchor, extra: { label?: string } = {}): NodeId {
    if (this.nodes[id]) throw new Error(`duplicate node ${id}`);
    this.nodes[id] = { ...extra, id, x: 0, y: lane * LANE_PX, osm };
    this.lanes[id] = lane;
    if (this.current) this.nodeStation[id] = this.current;
    return id;
  }

  edge(id: string, from: NodeId, to: NodeId, opts: LineEdgeOpts): string {
    if (this.edges[id]) throw new Error(`duplicate edge ${id}`);
    const a = this.nodes[from];
    const b = this.nodes[to];
    if (!a) throw new Error(`edge ${id}: unknown node ${from}`);
    if (!b) throw new Error(`edge ${id}: unknown node ${to}`);
    this.edges[id] = {
      id,
      from,
      to,
      polyline: [
        { x: a.x, y: a.y },
        { x: b.x, y: b.y },
      ],
      lengthM: 1,
      defaultVmaxKmh: opts.vmaxKmh ?? ROLE_VMAX_KMH[opts.role],
      lodMin: ROLE_LOD_MIN[opts.role],
      role: opts.role,
      stationId: opts.stationId ?? this.current ?? undefined,
      tags: opts.tags,
    };
    this.edgeLayout[id] = { lane: opts.lane, bend: opts.bend };
    return id;
  }

  /** ホーム（lanes の段の間、from〜to のノードの横範囲） */
  platform(lanes: [number, number], from: NodeId, to: NodeId): void {
    if (!this.current) throw new Error('platform は station の中で呼ぶ');
    this.platforms.push({ stationId: this.current, lanes, from, to });
  }

  build(): LineTopology {
    const graph = { nodes: this.nodes, edges: this.edges };
    const issues = validateGraph(graph);
    for (const p of this.platforms) {
      if (!this.nodes[p.from] || !this.nodes[p.to]) issues.push(`platform ${p.stationId}: 未知のノード`);
    }
    if (issues.length) throw new Error(`invalid graph:\n${issues.join('\n')}`);
    return {
      graph,
      lanes: this.lanes,
      nodeStation: this.nodeStation,
      edgeLayout: this.edgeLayout,
      stations: this.stations,
      platforms: this.platforms,
    };
  }
}

export interface LineLayoutOptions {
  /** 線路に沿った距離の基準にする進路（ノード列。下り本線など） */
  reference: NodeId[];
  /** 駅の範囲の縮尺 [世界座標/m] */
  stationScale?: number;
  /** 駅間の縮尺 [世界座標/m] */
  betweenScale?: number;
  /** 駅の範囲をノードの外側へ広げる距離 [m] */
  stationPadM?: number;
  directionLabels: { left: string; right: string };
}

export interface LineLayout {
  graph: TrackGraph;
  schematic: SectionSchematic;
  /** ノード → 基準の進路に沿った距離 [m] */
  chainage: Record<NodeId, number>;
}

/** 点 p を折れ線 pts に射影したときの、始点からの距離 */
function project(pts: Pt[], cum: number[], p: Pt): number {
  let best = { d: Infinity, s: 0 };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
    const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    if (d < best.d) best = { d, s: cum[i] + t * Math.sqrt(L2) };
  }
  return best.s;
}

/** applyGeo 済みのグラフ（topology と同じノード・エッジ）に配線図の座標を付ける */
export function layoutLine(topo: LineTopology, geoGraph: TrackGraph, opts: LineLayoutOptions): LineLayout {
  const kIn = opts.stationScale ?? 1.3;
  const kOut = opts.betweenScale ?? 0.35;
  const pad = opts.stationPadM ?? 50;

  // ---- 基準の進路の線形（地図上の平面座標）
  const refLine: LatLon[] = [];
  for (let i = 0; i + 1 < opts.reference.length; i++) {
    const [a, b] = [opts.reference[i], opts.reference[i + 1]];
    const e = Object.values(geoGraph.edges).find((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a));
    if (!e?.geoLine) throw new Error(`layoutLine: 基準の進路 ${a} → ${b} のエッジ（地図上の線形）が無い`);
    const line = e.from === a ? e.geoLine : [...e.geoLine].reverse();
    refLine.push(...(refLine.length ? line.slice(1) : line));
  }
  const proj = new LocalProjection(refLine[0]);
  const refPts = refLine.map((c) => proj.toXY(c));
  const cum = [0];
  for (let i = 1; i < refPts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(refPts[i].x - refPts[i - 1].x, refPts[i].y - refPts[i - 1].y));
  }
  const chainage: Record<NodeId, number> = {};
  for (const n of Object.values(geoGraph.nodes)) {
    if (n.lat == null || n.lon == null) throw new Error(`layoutLine: ${n.id} に地図上の位置が無い`);
    chainage[n.id] = project(refPts, cum, proj.toXY([n.lat, n.lon]));
  }

  // ---- 駅の範囲（広げて描く）と距離 → x の対応
  const ranges = new Map<string, [number, number]>();
  for (const [id, st] of Object.entries(topo.nodeStation)) {
    const s = chainage[id];
    const r = ranges.get(st) ?? [s, s];
    ranges.set(st, [Math.min(r[0], s), Math.max(r[1], s)]);
  }
  const zones = [...ranges.values()].map(([a, b]) => [a - pad, b + pad]).sort((p, q) => p[0] - q[0]);
  const merged: number[][] = [];
  for (const z of zones) {
    const last = merged.at(-1);
    if (last && z[0] <= last[1]) last[1] = Math.max(last[1], z[1]);
    else merged.push([...z]);
  }
  const sMin = Math.min(...Object.values(chainage));
  const X0 = 60;
  const xOf = (s: number) => {
    let x = X0;
    let at = sMin;
    for (const [a, b] of merged) {
      if (s <= a) break;
      x += (Math.min(s, a) - at) * kOut;
      x += (Math.min(s, b) - a) * kIn;
      at = Math.min(s, b);
      if (s <= b) return x;
    }
    return x + (s - at) * kOut;
  };

  const laneVals = Object.values(topo.lanes);
  const minLane = Math.min(...laneVals);
  const maxLane = Math.max(...laneVals);
  const Y0 = 90 - minLane * LANE_PX;
  const yOf = (lane: number) => Y0 + lane * LANE_PX;

  const nodes: Record<NodeId, TrackNode> = {};
  for (const n of Object.values(geoGraph.nodes)) {
    nodes[n.id] = { ...n, x: xOf(chainage[n.id]), y: yOf(topo.lanes[n.id]) };
  }

  // ---- エッジの折れ線
  const degree = new Map<NodeId, number>();
  for (const e of Object.values(geoGraph.edges)) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  const isSwitch = (id: NodeId) => (degree.get(id) ?? 0) >= 3;
  const edges: Record<string, TrackEdge> = {};
  for (const e of Object.values(geoGraph.edges)) {
    const a = nodes[e.from];
    const b = nodes[e.to];
    const lay = topo.edgeLayout[e.id] ?? {};
    let pts: Pt[];
    if (lay.lane == null && a.y === b.y) {
      pts = [
        { x: a.x, y: a.y },
        { x: b.x, y: b.y },
      ];
    } else {
      let lane = lay.lane;
      let bend = lay.bend;
      if (lane == null) {
        if (!bend) {
          const sa = isSwitch(e.from);
          const sb = isSwitch(e.to);
          bend = sa && !sb ? 'from' : sb && !sa ? 'to' : 'straight';
        }
        if (bend === 'from') lane = topo.lanes[e.to];
        else if (bend === 'to') lane = topo.lanes[e.from];
      }
      if (lane == null) {
        pts = [
          { x: a.x, y: a.y },
          { x: b.x, y: b.y },
        ];
      } else {
        const y = yOf(lane);
        const dir = Math.sign(b.x - a.x) || 1;
        const span = Math.abs(b.x - a.x);
        const both = a.y !== y && b.y !== y;
        const run = (dy: number) => Math.min(Math.abs(dy) * 1.15, both ? span / 2 : span);
        pts = [{ x: a.x, y: a.y }];
        if (a.y !== y) pts.push({ x: a.x + dir * run(y - a.y), y });
        if (b.y !== y) pts.push({ x: b.x - dir * run(y - b.y), y });
        pts.push({ x: b.x, y: b.y });
      }
    }
    edges[e.id] = { ...e, polyline: pts };
  }

  // ---- 駅の図形
  const xs = Object.values(nodes).map((n) => n.x);
  const worldW = Math.max(...xs) + X0;
  const labelY = yOf(maxLane) + 80;
  const stations: StationSummary[] = topo.stations.map((st) => {
    const plats: Rect[] = topo.platforms
      .filter((p) => p.stationId === st.id)
      .map((p) => {
        const [x1, x2] = [nodes[p.from].x, nodes[p.to].x].sort((u, v) => u - v);
        const [y1, y2] = p.lanes.map(yOf).sort((u, v) => u - v);
        return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
      });
    const own = Object.keys(topo.nodeStation).filter((id) => topo.nodeStation[id] === st.id).map((id) => nodes[id]);
    const box = plats.length
      ? plats
      : own.map((n) => ({ x: n.x, y: n.y, w: 0, h: 0 }));
    const bx1 = Math.min(...box.map((r) => r.x));
    const bx2 = Math.max(...box.map((r) => r.x + r.w));
    const by1 = Math.min(...own.map((n) => n.y), ...box.map((r) => r.y));
    const by2 = Math.max(...own.map((n) => n.y), ...box.map((r) => r.y + r.h));
    return {
      id: st.id,
      name: st.name,
      bbox: { x: bx1 - 30, y: by1 - 40, w: bx2 - bx1 + 60, h: by2 - by1 + 80 },
      platforms: plats,
      labelAt: { x: (bx1 + bx2) / 2, y: labelY },
    };
  });

  const schematic: SectionSchematic = {
    world: { width: worldW, height: labelY + 50 },
    stations,
    corridors: {
      down: { y: yOf(0), x1: X0, x2: worldW - X0 },
      up: { y: yOf(1), x1: X0, x2: worldW - X0 },
    },
    directionLabels: opts.directionLabels,
  };
  return { graph: { nodes, edges }, schematic, chainage };
}
