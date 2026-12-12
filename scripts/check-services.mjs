// デモの列車どうしがぶつからないかを確かめる。
//   実行: npm run check-services
// 全列車を走らせ、0.5 秒ごとに各列車がかかっているエッジ・ノード（分岐点）を調べて、同じ時刻に
// 別の列車がいたら衝突として表示する（終了コード 1）。発車前・到着後にホームで止まっている列車も含める。
// 閉塞（信号）は扱わないので、同じエッジに 2 本いなければよい、という簡単な基準。
// あわせて各列車の停車駅の着発時刻を表示する（発車時刻の調整用）。
import {
  ikebukuroShikiGraph as graph,
  tojoServices,
  tojoSpeedLimits,
} from '../src/data/tojo/index.ts';
import { simulateRoute } from '../src/sim/simulateRoute.ts';
import { trainLengthM } from '../src/types/train.ts';

const DT = 0.5;
const fmt = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

const runs = tojoServices.map((svc) => {
  const len = trainLengthM(svc.train);
  const sim = simulateRoute(graph, svc.route, tojoSpeedLimits, {
    trainLengthM: len,
    entrySpeedKmh: svc.entrySpeedKmh,
    exitRunning: svc.exitRunning,
  });
  return { svc, sim, len };
});
const horizon = Math.max(...runs.map((r) => r.svc.departSec + r.sim.durationSec)) + 5;

/** `${種類}|${id}|${時刻の番号}` → 列車 */
const occ = new Map();
const conflicts = new Map();
for (const { svc, sim, len } of runs) {
  const parts = sim.geometry.parts;
  for (let ti = 0; ti * DT <= horizon; ti++) {
    const local = ti * DT - svc.departSec;
    let head;
    if (local < 0) {
      if (svc.entrySpeedKmh != null) continue; // 区間外から進入する列車はまだいない
      head = sim.stateAt(0).headM;
    } else if (local > sim.durationSec) {
      if (svc.exitRunning) continue;
      head = sim.stateAt(sim.durationSec).headM;
    } else {
      head = sim.stateAt(local).headM;
    }
    const [a, b] = [head - len, head];
    const keys = [];
    for (const p of parts) {
      const s0 = p.startM;
      const s1 = p.startM + p.lengthM;
      if (s1 <= a || s0 >= b) continue;
      keys.push(`edge|${p.edge.id}`);
      if (s0 >= a && s0 <= b) keys.push(`node|${p.forward ? p.edge.from : p.edge.to}`);
      if (s1 >= a && s1 <= b) keys.push(`node|${p.forward ? p.edge.to : p.edge.from}`);
    }
    for (const k of keys) {
      const key = `${k}|${ti}`;
      const other = occ.get(key);
      if (other && other !== svc.id) {
        const c = `${other} × ${svc.id} @ ${k}`;
        if (!conflicts.has(c)) conflicts.set(c, ti * DT);
      } else {
        occ.set(key, svc.id);
      }
    }
  }
}

for (const { svc, sim } of runs) {
  const stops = sim.segments
    .filter((s) => s.dwellSec > 0 || s.edgeIndex === sim.segments.length - 1)
    .map((s) => {
      const e = graph.edges[s.edgeId];
      const node = s.forward ? e.to : e.from;
      const st = e.stationId ?? node;
      const arr = s.exitSec == null ? '—' : fmt(svc.departSec + s.exitSec);
      const dep = s.exitSec == null ? '' : `→${fmt(svc.departSec + s.exitSec + s.dwellSec)}`;
      return `${st} ${arr}${s.dwellSec > 0 ? dep : ''}`;
    });
  console.log(`${svc.id}（${fmt(svc.departSec)} 発、${(sim.geometry.totalM / 1000).toFixed(1)} km、${fmt(sim.durationSec)}）\n  ${stops.join(' / ')}`);
}

if (conflicts.size) {
  console.error(`\n衝突 ${conflicts.size} 件:`);
  for (const [c, t] of [...conflicts].sort((x, y) => x[1] - y[1])) console.error(`  ${fmt(t)} ${c}`);
  process.exit(1);
}
console.log(`\n衝突なし（${runs.length} 列車、${fmt(horizon)} まで）`);
