import type { RoutedEdge, TrackEdge, TrackGraph } from '../types/graph';
import type { TrainHeadPosition } from '../types/train';
import { polylineLength, type Pt } from './build';

interface Part {
  edge: TrackEdge;
  forward: boolean;
  /** 進路始端からのこのエッジ始端距離 [m] */
  startM: number;
  lengthM: number;
  /** 進行方向に並べた折れ線 */
  pts: Pt[];
  /** pts 各点のエッジ内距離 [m]（折れ線長に比例配分） */
  cumM: number[];
}

/**
 * 進路を「始端からの距離 s [m]」で扱うためのジオメトリ。
 * 各エッジ内では、実長 lengthM を折れ線長に比例して割り当てる（配線図は縮尺が一定でない）。
 * line でエッジの折れ線を選ぶ（既定は配線図の polyline。地図では geoLine を平面に直したもの）。
 */
export class RouteGeometry {
  readonly parts: Part[];
  readonly totalM: number;

  constructor(
    graph: TrackGraph,
    route: RoutedEdge[],
    line: (edge: TrackEdge) => Pt[] = (edge) => edge.polyline,
  ) {
    let s = 0;
    this.parts = route.map((re) => {
      const edge = graph.edges[re.edgeId];
      if (!edge) throw new Error(`RouteGeometry: unknown edge ${re.edgeId}`);
      const edgePts = line(edge);
      const pts = re.forward ? edgePts : [...edgePts].reverse();
      const totalPx = polylineLength(pts) || 1;
      const cumM = [0];
      let acc = 0;
      for (let i = 1; i < pts.length; i++) {
        acc += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        cumM.push((acc / totalPx) * edge.lengthM);
      }
      const part: Part = {
        edge,
        forward: re.forward,
        startM: s,
        lengthM: edge.lengthM,
        pts,
        cumM,
      };
      s += edge.lengthM;
      return part;
    });
    this.totalM = s;
  }

  /** s を含むエッジ番号（範囲外は端のエッジ） */
  partIndexAt(s: number): number {
    const n = this.parts.length;
    if (n === 0) return -1;
    for (let i = 0; i < n; i++) {
      const p = this.parts[i];
      if (s < p.startM + p.lengthM) return i;
    }
    return n - 1;
  }

  /** 進路上の点と接線角（s は [0, totalM] に丸める） */
  pointAt(s: number): { x: number; y: number; angle: number } {
    const i = this.partIndexAt(s);
    const p = this.parts[i];
    const local = Math.min(Math.max(s - p.startM, 0), p.lengthM);
    let k = 1;
    while (k < p.cumM.length - 1 && p.cumM[k] < local) k++;
    const a = p.pts[k - 1];
    const b = p.pts[k];
    const segM = p.cumM[k] - p.cumM[k - 1];
    const t = segM > 0 ? (local - p.cumM[k - 1]) / segM : 0;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      angle: Math.atan2(b.y - a.y, b.x - a.x),
    };
  }

  /** s をエッジ上の先頭位置表現へ変換 */
  headAt(s: number): TrainHeadPosition | null {
    const i = this.partIndexAt(s);
    if (i < 0) return null;
    const p = this.parts[i];
    const local = Math.min(Math.max(s - p.startM, 0), p.lengthM);
    return {
      edgeId: p.edge.id,
      forward: p.forward,
      sM: p.forward ? local : p.lengthM - local,
    };
  }

  /**
   * 区間 [s0, s1] の折れ線（進行方向順）。進路外の部分は切り捨てる。
   * 分岐器の斜線などエッジの折れ点・境界をそのまま含むので、車両が線路に沿って曲がる。
   */
  path(s0: number, s1: number): Pt[] {
    const a = Math.max(s0, 0);
    const b = Math.min(s1, this.totalM);
    if (b <= a) return [];
    const out: Pt[] = [];
    const push = (pt: Pt) => {
      const last = out[out.length - 1];
      if (!last || Math.hypot(last.x - pt.x, last.y - pt.y) > 1e-6) out.push({ x: pt.x, y: pt.y });
    };
    push(this.pointAt(a));
    for (const p of this.parts) {
      if (p.startM >= b) break;
      if (p.startM + p.lengthM <= a) continue;
      for (let k = 0; k < p.pts.length; k++) {
        const sv = p.startM + p.cumM[k];
        if (sv > a && sv < b) push(p.pts[k]);
      }
    }
    push(this.pointAt(b));
    return out;
  }

  /** 進路全体の折れ線 */
  fullPath(): Pt[] {
    return this.path(0, this.totalM);
  }
}
