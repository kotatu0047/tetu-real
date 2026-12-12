import type {
  EdgeRole,
  NodeId,
  RoutedEdge,
  TrackEdge,
  TrackGraph,
  TrackNode,
} from '../types/graph';

export type Pt = { x: number; y: number };

export function polylineLength(pts: Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

/** 役割ごとの既定最高速度 [km/h]（speedLimits で個別に上書きする前提の仮値） */
export const ROLE_VMAX_KMH: Record<EdgeRole, number> = {
  main: 100,
  platform: 100,
  pass: 100,
  connector: 45,
  crossover: 35,
  siding: 25,
};

export const ROLE_LOD_MIN: Record<EdgeRole, 0 | 1 | 2> = {
  main: 1,
  platform: 1,
  pass: 1,
  connector: 1,
  crossover: 2,
  siding: 2,
};

export interface EdgeOpts {
  role: EdgeRole;
  /** from と to の間の折れ点（端点はノード座標から自動で補う） */
  via?: Pt[];
  /** 実長 [m]。省略時は折れ線長 × mPerUnit */
  lengthM?: number;
  vmaxKmh?: number;
  stationId?: string;
  tags?: string[];
  lodMin?: 0 | 1 | 2;
}

/**
 * ノード座標から折れ線の端点を自動生成するビルダー。
 * 端点の手入力ずれ（ノードと polyline が離れる）を構造的に防ぐ。
 */
export class GraphBuilder {
  readonly nodes: Record<NodeId, TrackNode> = {};
  readonly edges: Record<string, TrackEdge> = {};
  private readonly mPerUnit: number;

  constructor(mPerUnit: number) {
    this.mPerUnit = mPerUnit;
  }

  node(id: NodeId, x: number, y: number, extra: Partial<TrackNode> = {}): NodeId {
    if (this.nodes[id]) throw new Error(`duplicate node ${id}`);
    this.nodes[id] = { ...extra, id, x, y };
    return id;
  }

  edge(id: string, from: NodeId, to: NodeId, opts: EdgeOpts): string {
    if (this.edges[id]) throw new Error(`duplicate edge ${id}`);
    const a = this.nodes[from];
    const b = this.nodes[to];
    if (!a) throw new Error(`edge ${id}: unknown node ${from}`);
    if (!b) throw new Error(`edge ${id}: unknown node ${to}`);
    const polyline = [{ x: a.x, y: a.y }, ...(opts.via ?? []), { x: b.x, y: b.y }];
    this.edges[id] = {
      id,
      from,
      to,
      polyline,
      lengthM: opts.lengthM ?? Math.round(polylineLength(polyline) * this.mPerUnit),
      defaultVmaxKmh: opts.vmaxKmh ?? ROLE_VMAX_KMH[opts.role],
      lodMin: opts.lodMin ?? ROLE_LOD_MIN[opts.role],
      role: opts.role,
      stationId: opts.stationId,
      tags: opts.tags,
    };
    return id;
  }

  build(): TrackGraph {
    const graph = { nodes: this.nodes, edges: this.edges };
    const issues = validateGraph(graph);
    if (issues.length) throw new Error(`invalid graph:\n${issues.join('\n')}`);
    return graph;
  }
}

/** グラフの整合性チェック（問題の一覧を返す。空なら OK） */
export function validateGraph(graph: TrackGraph): string[] {
  const issues: string[] = [];
  for (const e of Object.values(graph.edges)) {
    const a = graph.nodes[e.from];
    const b = graph.nodes[e.to];
    if (!a || !b) {
      issues.push(`${e.id}: 存在しないノードを参照 (${e.from} → ${e.to})`);
      continue;
    }
    if (!(e.lengthM > 0)) issues.push(`${e.id}: lengthM が正でない (${e.lengthM})`);
    if (e.polyline.length < 2) {
      issues.push(`${e.id}: polyline の点が 2 未満`);
      continue;
    }
    const p0 = e.polyline[0];
    const p1 = e.polyline[e.polyline.length - 1];
    if (Math.hypot(p0.x - a.x, p0.y - a.y) > 0.5) {
      issues.push(`${e.id}: polyline 始点が ${e.from} と一致しない`);
    }
    if (Math.hypot(p1.x - b.x, p1.y - b.y) > 0.5) {
      issues.push(`${e.id}: polyline 終点が ${e.to} と一致しない`);
    }
  }
  return issues;
}

/**
 * ノード列から進路（RoutedEdge[]）を組み立てる。
 * 隣接ノード間のエッジを探し、向き（forward）を自動で決める。
 * dwellAt: ノード ID → そのノードでの停車秒
 */
export function buildRoute(
  graph: TrackGraph,
  nodePath: NodeId[],
  dwellAt: Record<NodeId, number> = {},
): RoutedEdge[] {
  const route: RoutedEdge[] = [];
  for (let i = 0; i + 1 < nodePath.length; i++) {
    const a = nodePath[i];
    const b = nodePath[i + 1];
    const edge = Object.values(graph.edges).find(
      (e) => (e.from === a && e.to === b) || (e.from === b && e.to === a),
    );
    if (!edge) throw new Error(`buildRoute: ${a} と ${b} を結ぶエッジがない`);
    const re: RoutedEdge = { edgeId: edge.id, forward: edge.from === a };
    if (dwellAt[b] != null) re.dwellSec = dwellAt[b];
    route.push(re);
  }
  return route;
}

/** 進路の連続性チェック（各エッジの終端が次のエッジの始端と一致するか） */
export function validateRoute(graph: TrackGraph, route: RoutedEdge[]): string[] {
  const issues: string[] = [];
  let prevEnd: NodeId | null = null;
  route.forEach((re, i) => {
    const e = graph.edges[re.edgeId];
    if (!e) {
      issues.push(`#${i}: 未知のエッジ ${re.edgeId}`);
      prevEnd = null;
      return;
    }
    const start = re.forward ? e.from : e.to;
    if (prevEnd && prevEnd !== start) {
      issues.push(`#${i} ${re.edgeId}: ${prevEnd} から続いていない（始端 ${start}）`);
    }
    prevEnd = re.forward ? e.to : e.from;
  });
  return issues;
}
