// 配線グラフ（ノードの osm 指定）と OSM の線路データから、各エッジの地図上の線形と実長を求め、
// src/data/tojo/sections/<区間>.geo.json に書き出す。区間の設定は sections.mjs。
//   実行: npm run osm:geo [-- 区間ID]
//
// 各エッジは、両端ノードの位置を OSM の線路網の上で最短経路でつないだもの。経路は各 OSM ノードで
// 35° より大きく折れない（分岐器で折り返さない）。次のどれかに当たるとエラーにする:
//   - 経路が見つからない / 経路の途中に別のノードがある（つなぎ方が配線図と違う）
//   - near 指定の点が線路から離れている（way 指定は 15 m、それ以外は 5 m）
//   - way を指定しない near で、別の線路が同じくらい近い（どちらの線路か紛らわしい）
// ホーム（OSM のホームの輪郭）も地図に描くので一緒に書き出す。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LocalProjection, geoLength } from '../../src/graph/geo.ts';
import { sectionFromArgs } from './sections.mjs';
import { railNetwork, shortestPath } from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const section = sectionFromArgs();
const graph = (await import(pathToFileURL(resolve(ROOT, section.graphModule)).href))[section.graphExport];
const osm = JSON.parse(readFileSync(resolve(ROOT, section.osm), 'utf8'));
const OUT = resolve(ROOT, section.geo);
const MAX_SNAP_M = 5;
const MAX_WAY_SNAP_M = 15;
/** way を指定しない near で、別の線路がこれより近くにあれば紛らわしいとみなす [m] */
const AMBIGUOUS_M = 1.0;
const MAX_TURN_DEG = 35;

const rails = osm.ways.filter((w) => w.tags.railway === 'rail' || w.tags.railway === 'subway');
const proj = new LocalProjection(rails[0].coords[0]);
const net = railNetwork(osm, proj);
const coordOf = new Map();
for (const w of rails) w.nodes.forEach((n, i) => coordOf.set(n, w.coords[i]));

const errors = [];

/** way（とその点列）の中で p に最も近い点 */
function nearestOnWay(w, p) {
  let best = null;
  for (let i = 0; i + 1 < w.nodes.length; i++) {
    const A = net.xy.get(w.nodes[i]);
    const B = net.xy.get(w.nodes[i + 1]);
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / (dx * dx + dy * dy || 1)));
    const q = { x: A.x + t * dx, y: A.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (!best || d < best.d) best = { w, i, t, q, d };
  }
  return best;
}

/** 線路の区間 a–b の途中に仮想ノードを差し込む */
function splitEdge(a, b, vid, q) {
  net.xy.set(vid, q);
  coordOf.set(vid, proj.toLatLon(q));
  net.adj.set(vid, [a, b]);
  net.adj.set(a, net.adj.get(a).map((n) => (n === b ? vid : n)));
  net.adj.set(b, net.adj.get(b).map((n) => (n === a ? vid : n)));
}

/** 配線図ノード → 線路網のノード */
const anchorOf = new Map();
for (const node of Object.values(graph.nodes)) {
  const a = node.osm;
  if (!a) {
    errors.push(`${node.id}: osm 指定が無い`);
    continue;
  }
  if ('osmNode' in a) {
    if (!net.adj.has(a.osmNode)) errors.push(`${node.id}: OSM ノード ${a.osmNode} が線路データに無い`);
    anchorOf.set(node.id, a.osmNode);
    continue;
  }
  const p = proj.toXY(a.near);
  let best;
  if ('track' in a || 'way' in a) {
    const w = 'way' in a ? rails.find((x) => x.id === a.way) : rails.find((x) => x.role === a.track);
    if (!w) {
      errors.push(`${node.id}: 線路 ${'way' in a ? `way ${a.way}` : a.track} が OSM データに無い`);
      continue;
    }
    best = nearestOnWay(w, p);
    const limit = 'way' in a ? MAX_WAY_SNAP_M : MAX_SNAP_M;
    if (best.d > limit) errors.push(`${node.id}: ${'way' in a ? `way ${a.way}` : a.track} から ${best.d.toFixed(1)} m 離れている`);
  } else {
    const cands = rails.map((w) => nearestOnWay(w, p)).sort((u, v) => u.d - v.d);
    best = cands[0];
    if (best.d > MAX_SNAP_M) errors.push(`${node.id}: いちばん近い線路から ${best.d.toFixed(1)} m 離れている`);
    // 同じ点でつながる way（分割された同じ線路）は除いて、別の線路が近すぎないか
    const other = cands.find((c) => Math.hypot(c.q.x - best.q.x, c.q.y - best.q.y) > 0.5);
    if (other && other.d - best.d < AMBIGUOUS_M) {
      errors.push(`${node.id}: way ${best.w.id} と way ${other.w.id} のどちらの線路か紛らわしい（way を指定する）`);
    }
  }
  const [na, nb] = [best.w.nodes[best.i], best.w.nodes[best.i + 1]];
  if (best.t <= 0.01 || best.t >= 0.99) {
    // 既存ノードの上ならそれを使う
    anchorOf.set(node.id, best.t <= 0.01 ? na : nb);
  } else {
    // 同じ区間に複数のノードが乗るときは、先に差し込んだ仮想ノードとの間を分ける
    let [u, v] = [na, nb];
    while (!net.adj.get(u).includes(v)) {
      const mid = net.adj.get(u).find((m) => typeof m === 'string' && net.adj.get(m).includes(v));
      if (!mid) break;
      const dm = Math.hypot(net.xy.get(mid).x - net.xy.get(u).x, net.xy.get(mid).y - net.xy.get(u).y);
      const dq = Math.hypot(best.q.x - net.xy.get(u).x, best.q.y - net.xy.get(u).y);
      if (dq < dm) v = mid;
      else u = mid;
    }
    const vid = `@${node.id}`;
    splitEdge(u, v, vid, best.q);
    anchorOf.set(node.id, vid);
  }
}

const anchorNodes = new Map([...anchorOf].map(([g, a]) => [a, g]));
const round7 = (v) => Math.round(v * 1e7) / 1e7;
const geoEdges = {};
const report = [];

for (const e of Object.values(graph.edges)) {
  const a = anchorOf.get(e.from);
  const b = anchorOf.get(e.to);
  if (a == null || b == null) continue;
  // 別のノードを経由しない経路を探す（見つからなければ、経由する経路を探してエラーの説明に使う）
  const path = shortestPath(net, a, b, MAX_TURN_DEG, new Set(anchorNodes.keys())) ?? shortestPath(net, a, b, MAX_TURN_DEG);
  if (!path) {
    errors.push(`${e.id}: ${e.from} → ${e.to} の経路が OSM の線路網に無い（${MAX_TURN_DEG}° より大きく折れずに行けない）`);
    continue;
  }
  const others = path.slice(1, -1).filter((n) => anchorNodes.has(n));
  if (others.length) {
    errors.push(`${e.id}: 経路の途中に別のノード ${others.map((n) => anchorNodes.get(n)).join(', ')} がある`);
  }
  const coords = path.map((n) => coordOf.get(n).map(round7));
  const lengthM = Math.round(geoLength(coords) * 10) / 10;
  geoEdges[e.id] = { lengthM, coords };
  report.push(`${e.id.padEnd(12)} ${String(lengthM).padStart(7)} m`);
}

if (errors.length) {
  console.error(`地図データを作れなかった:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

const out = {
  attribution: osm.attribution,
  source: `OpenStreetMap（${osm.fetchedAt} 取得、${section.osm}）から scripts/osm/build-geo.mjs で生成`,
  nodes: Object.fromEntries([...anchorOf].map(([g, a]) => [g, coordOf.get(a).map(round7)])),
  edges: geoEdges,
  platforms: osm.ways
    .filter((w) => w.role === 'platform' || w.tags.railway === 'platform')
    .map((w) => w.coords.map((c) => c.map(round7))),
};
const body = JSON.stringify(out, (k, v) => (Array.isArray(v) && k !== '' && k !== 'platforms' ? JSON.stringify(v) : v), 1).replace(
  /"(\[.*?\])"/g,
  (_m, a) => a,
);
writeFileSync(OUT, body + '\n');
if (process.argv.includes('--verbose')) console.log(report.join('\n'));
const total = Object.values(geoEdges).reduce((s, g) => s + g.lengthM, 0);
console.log(`保存: ${OUT}（ノード ${anchorOf.size}、エッジ ${report.length}、線路の延長 ${(total / 1000).toFixed(1)} km）`);
