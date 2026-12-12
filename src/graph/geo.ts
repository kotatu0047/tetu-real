import type { LatLon, RoutedEdge, TrackGraph } from '../types/graph';
import { RouteGeometry } from './routeGeometry';

/** 地球の平均半径 [m] */
const EARTH_R = 6_371_008.8;
const RAD = Math.PI / 180;

/**
 * 区間程度（数 km）の範囲で使う平面近似（正距円筒）。
 * x = 東向き [m]、y = 北向き [m]。数 km の範囲なら誤差は 0.1% 未満。
 */
export class LocalProjection {
  private readonly kx: number;
  private readonly ky = EARTH_R * RAD;
  readonly origin: LatLon;

  constructor(origin: LatLon) {
    this.origin = origin;
    this.kx = EARTH_R * RAD * Math.cos(origin[0] * RAD);
  }

  toXY([lat, lon]: LatLon): { x: number; y: number } {
    return { x: (lon - this.origin[1]) * this.kx, y: (lat - this.origin[0]) * this.ky };
  }

  toLatLon(p: { x: number; y: number }): LatLon {
    return [this.origin[0] + p.y / this.ky, this.origin[1] + p.x / this.kx];
  }
}

/** 折れ線の長さ [m] */
export function geoLength(coords: LatLon[]): number {
  if (coords.length < 2) return 0;
  const proj = new LocalProjection(coords[0]);
  let len = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = proj.toXY(coords[i - 1]);
    const b = proj.toXY(coords[i]);
    len += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return len;
}

/** scripts/osm/build-geo.mjs が出力する、区間の地図上の線形 */
export interface SectionGeo {
  attribution: string;
  source: string;
  nodes: Record<string, LatLon>;
  edges: Record<string, { lengthM: number; coords: LatLon[] }>;
  /** 地図に描くホームの輪郭 */
  platforms?: LatLon[][];
}

/**
 * 配線グラフに地図上の位置と実長を付ける。
 * 全ノード・全エッジの地図データがそろっていなければエラー（geo.json の作り直しが必要）。
 */
export function applyGeo(graph: TrackGraph, geo: SectionGeo): TrackGraph {
  const missing = [
    ...Object.keys(graph.nodes).filter((id) => !geo.nodes[id]).map((id) => `node ${id}`),
    ...Object.keys(graph.edges).filter((id) => !geo.edges[id]).map((id) => `edge ${id}`),
  ];
  if (missing.length) {
    throw new Error(
      `地図データが足りない（npm run osm:geo で作り直す）: ${missing.join(', ')}`,
    );
  }
  const nodes = Object.fromEntries(
    Object.values(graph.nodes).map((n) => {
      const [lat, lon] = geo.nodes[n.id];
      return [n.id, { ...n, lat, lon }];
    }),
  );
  const edges = Object.fromEntries(
    Object.values(graph.edges).map((e) => {
      const g = geo.edges[e.id];
      return [e.id, { ...e, lengthM: g.lengthM, geoLine: g.coords }];
    }),
  );
  return { nodes, edges };
}

/** 進路を地図上の平面座標（proj）で扱う RouteGeometry。applyGeo 済みのグラフが必要 */
export function geoRouteGeometry(
  graph: TrackGraph,
  route: RoutedEdge[],
  proj: LocalProjection,
): RouteGeometry {
  return new RouteGeometry(graph, route, (edge) => {
    if (!edge.geoLine) throw new Error(`${edge.id}: 地図上の線形が無い（applyGeo 前のグラフ）`);
    return edge.geoLine.map((c) => proj.toXY(c));
  });
}
