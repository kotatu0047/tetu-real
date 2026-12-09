import type { RoutedEdge, TrackGraph } from '../types/graph';
import type { KinematicsParams, SpeedLimitTable } from '../types/speed';
import { DEFAULT_KINEMATICS } from '../types/speed';
import { RouteGeometry } from '../graph/routeGeometry';
import { kmhToMs, speedProfile } from './kinematics';

export interface RouteSegmentTiming {
  edgeIndex: number;
  edgeId: string;
  forward: boolean;
  lengthM: number;
  vmaxKmh: number;
  /** 先頭がこのエッジに入った時刻（出発位置より手前のエッジは null） */
  enterSec: number | null;
  /** 先頭がこのエッジ終端に達した時刻 */
  exitSec: number | null;
  dwellSec: number;
}

export interface SimState {
  /** 進路始端からの先頭距離 [m]（区間外へ出入りする列車は範囲外の値もとる） */
  headM: number;
  speedMs: number;
  dwelling: boolean;
}

export interface SimulationResult {
  geometry: RouteGeometry;
  segments: RouteSegmentTiming[];
  startM: number;
  endM: number;
  durationSec: number;
  /** 運転開始からの経過秒 → 状態（範囲外は端の状態） */
  stateAt(elapsedSec: number): SimState;
}

export interface SimulateOptions {
  /** 編成長 [m]。速度制限は最後尾が抜けるまで有効 */
  trainLengthM: number;
  kinematics?: KinematicsParams;
  /** 指定時: 始端へこの速度で進入。未指定: 最初の停車位置から発車 */
  entrySpeedKmh?: number;
  /** 終端を走り抜けて編成長ぶん先まで進む（区間外へ退出） */
  exitRunning?: boolean;
  /** 積分の刻み [m] */
  stepM?: number;
}

export function edgeVmaxKmh(
  graph: TrackGraph,
  edgeId: string,
  limits: SpeedLimitTable,
): number {
  return limits[edgeId] ?? graph.edges[edgeId]?.defaultVmaxKmh ?? 60;
}

/**
 * 進路全体で連続した速度プロファイルを作り、時刻→先頭位置を返す。
 * エッジ境界で速度は途切れず、停車点（dwellSec）と終端でのみ停止する。
 */
export function simulateRoute(
  graph: TrackGraph,
  route: RoutedEdge[],
  limits: SpeedLimitTable,
  opts: SimulateOptions,
): SimulationResult {
  const kin = opts.kinematics ?? DEFAULT_KINEMATICS;
  const stepM = opts.stepM ?? 1;
  const trainLen = opts.trainLengthM;
  const geometry = new RouteGeometry(graph, route);
  const total = geometry.totalM;
  const parts = geometry.parts;
  const vmaxMs = route.map((re) => kmhToMs(edgeVmaxKmh(graph, re.edgeId, limits)));

  // 停車点（エッジ終端の距離）
  const stops = route
    .map((re, i) => ({ at: parts[i].startM + parts[i].lengthM, dwell: re.dwellSec ?? 0, i }))
    .filter((_, i) => route[i].dwellSec != null);

  const entering = opts.entrySpeedKmh != null;
  const startM = entering || stops.length === 0 ? 0 : stops[0].at;
  const endM = opts.exitRunning ? total + trainLen : total;

  /** 先頭が s にいるとき編成がかかる全エッジの最小制限 */
  const vlimAt = (s: number): number => {
    let v = Infinity;
    const tail = s - trainLen;
    for (let i = 0; i < parts.length; i++) {
      const a = parts[i].startM;
      const b = a + parts[i].lengthM;
      const first = i === 0;
      const last = i === parts.length - 1;
      // 進路外（始端より手前 / 終端より先）は端のエッジの制限を延長して使う
      const lo = first ? -Infinity : a;
      const hi = last ? Infinity : b;
      if (lo <= s && hi > tail) v = Math.min(v, vmaxMs[i]);
    }
    return v;
  };

  // 区間（停車点〜停車点）ごとに速度列を求めて時刻をつなぐ
  const ts: number[] = [];
  const ss: number[] = [];
  const vs: number[] = [];
  let t = 0;
  const push = (s: number, v: number) => {
    ts.push(t);
    ss.push(s);
    vs.push(v);
  };

  push(startM, 0);
  const initialStop = stops.find((st) => Math.abs(st.at - startM) < 1e-6);
  if (!entering && initialStop) {
    t += initialStop.dwell;
    push(startM, 0);
  }

  const legEnds = stops.filter((st) => st.at > startM + 1e-6 && st.at < endM - 1e-6);
  const waypoints = [...legEnds.map((st) => ({ at: st.at, dwell: st.dwell, stop: true }))];
  waypoints.push({ at: endM, dwell: 0, stop: !opts.exitRunning });

  let legStart = startM;
  let v0 = entering ? kmhToMs(opts.entrySpeedKmh!) : 0;
  if (entering) vs[0] = Math.min(v0, vlimAt(startM));

  for (const wp of waypoints) {
    const len = wp.at - legStart;
    if (len > 1e-6) {
      const n = Math.max(1, Math.ceil(len / stepM));
      const ds = len / n;
      const vlim: number[] = [];
      for (let k = 0; k <= n; k++) vlim.push(vlimAt(legStart + k * ds));
      const v = speedProfile(vlim, ds, kin.accelMS2, kin.decelMS2, v0, wp.stop ? 0 : null);
      vs[vs.length - 1] = v[0];
      for (let k = 1; k <= n; k++) {
        const vm = (v[k - 1] + v[k]) / 2;
        t += vm > 1e-9 ? ds / vm : 0;
        push(legStart + k * ds, v[k]);
      }
      v0 = v[n];
    }
    if (wp.stop && wp.dwell > 0) {
      t += wp.dwell;
      push(wp.at, 0);
    }
    legStart = wp.at;
  }

  const durationSec = t;

  /** 先頭が距離 x に最初に達した時刻 */
  const timeAtM = (x: number): number | null => {
    if (x < ss[0] - 1e-6) return null;
    let lo = 0;
    let hi = ss.length - 1;
    if (x > ss[hi] + 1e-6) return null;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ss[mid] < x - 1e-9) lo = mid + 1;
      else hi = mid;
    }
    if (lo === 0) return ts[0];
    const s0 = ss[lo - 1];
    const s1 = ss[lo];
    const f = s1 > s0 ? (x - s0) / (s1 - s0) : 0;
    return ts[lo - 1] + (ts[lo] - ts[lo - 1]) * f;
  };

  const segments: RouteSegmentTiming[] = route.map((re, i) => ({
    edgeIndex: i,
    edgeId: re.edgeId,
    forward: re.forward,
    lengthM: parts[i].lengthM,
    vmaxKmh: edgeVmaxKmh(graph, re.edgeId, limits),
    enterSec: parts[i].startM >= startM - 1e-6 ? timeAtM(parts[i].startM) : null,
    exitSec: timeAtM(parts[i].startM + parts[i].lengthM),
    dwellSec: re.dwellSec ?? 0,
  }));

  return {
    geometry,
    segments,
    startM,
    endM,
    durationSec,
    stateAt(elapsedSec: number): SimState {
      const tt = Math.min(Math.max(elapsedSec, 0), durationSec);
      // ts は単調非減少。tt を含む区間 [k, k+1] を二分探索
      let lo = 0;
      let hi = ts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (ts[mid] <= tt) lo = mid;
        else hi = mid - 1;
      }
      const k = Math.min(lo, ts.length - 2);
      if (k < 0) return { headM: ss[0], speedMs: 0, dwelling: true };
      const s0 = ss[k];
      const s1 = ss[k + 1];
      const dt = ts[k + 1] - ts[k];
      if (s1 - s0 < 1e-9 || dt <= 0) {
        const atEnd = tt >= ts[k + 1];
        return { headM: atEnd ? s1 : s0, speedMs: atEnd ? vs[k + 1] : 0, dwelling: s1 - s0 < 1e-9 };
      }
      // 刻み内は等加速度
      const v0k = vs[k];
      const v1k = vs[k + 1];
      const a = (v1k - v0k) / dt;
      const tau = Math.min(Math.max(tt - ts[k], 0), dt);
      const headM = Math.min(s0 + v0k * tau + 0.5 * a * tau * tau, s1);
      return { headM, speedMs: Math.max(v0k + a * tau, 0), dwelling: false };
    },
  };
}
