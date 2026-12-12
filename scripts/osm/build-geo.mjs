// 配線グラフ（ノードの osm 指定）と OSM の線路データから、各エッジの地図上の線形と実長を求め、
// src/data/tojo/sections/tokiwadai-kamiitabashi.geo.json に書き出す。
//   実行: npm run osm:geo
//
// 各エッジは、両端ノードの位置を OSM の線路網の上で最短経路でつないだもの。
// 次のどれかに当たるとエラーにする（ノードの osm 指定か OSM データを見直す）:
//   - 経路が見つからない / 経路の途中に別のノードがある（つなぎ方が配線図と違う）
//   - 経路の途中で 35° 以上折れる（分岐器で折り返している）
//   - track + near の点が線路から 5 m 以上離れている
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LocalProjection, geoLength } from '../../src/graph/geo.ts';
import { tokiwadaiKamiitabashiTopology as graph } from '../../src/data/tojo/sections/tokiwadai-kamiitabashi.graph.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OSM_PATH = resolve(ROOT, 'src/data/tojo/osm/tokiwadai-kamiitabashi.osm.json');
const OUT = resolve(ROOT, 'src/data/tojo/sections/tokiwadai-kamiitabashi.geo.json');
const MAX_SNAP_M = 5;
const MAX_TURN_DEG = 35;

const osm = JSON.parse(readFileSync(OSM_PATH, 'utf8'));
const rails = osm.ways.filter((w) => w.tags.railway === 'rail');
const proj = new LocalProjection(rails[0].coords[0]);

/** OSM ノード ID（仮想ノードは文字列）→ 緯度経度 */
const coordOf = new Map();
/** 線路ごとのノード列（仮想ノードを差し込むので複製して持つ） */
const trackNodes = new Map();
for (const w of rails) {
  w.nodes.forEach((n, i) => coordOf.set(n, w.coords[i]));
  trackNodes.set(w.role, [...w.nodes]);
}

const errors = [];

/** 配線図ノード → 線路網のノード */
const anchorOf = new Map();
for (const node of Object.values(graph.nodes)) {
  const a = node.osm;
  if (!a) {
    errors.push(`${node.id}: osm 指定が無い`);
    continue;
  }
  if ('osmNode' in a) {
    if (!coordOf.has(a.osmNode)) errors.push(`${node.id}: OSM ノード ${a.osmNode} が線路データに無い`);
    anchorOf.set(node.id, a.osmNode);
    continue;
  }
  const list = trackNodes.get(a.track);
  if (!list) {
    errors.push(`${node.id}: 線路 ${a.track} が無い（fetch.mjs の role 名を使う）`);
    continue;
  }
  // 線路上で near に最も近い点を探し、そこに仮想ノードを差し込む
  const p = proj.toXY(a.near);
  let best = null;
  for (let i = 0; i + 1 < list.length; i++) {
    const A = proj.toXY(coordOf.get(list[i]));
    const B = proj.toXY(coordOf.get(list[i + 1]));
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const t = Math.max(0, Math.min(1, ((p.x - A.x) * dx + (p.y - A.y) * dy) / (dx * dx + dy * dy || 1)));
    const q = { x: A.x + t * dx, y: A.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (!best || d < best.d) best = { i, t, q, d };
  }
  if (best.d > MAX_SNAP_M) errors.push(`${node.id}: ${a.track} から ${best.d.toFixed(1)} m 離れている`);
  const vid = `@${node.id}`;
  coordOf.set(vid, proj.toLatLon(best.q));
  const at = best.t <= 0 ? best.i : best.t >= 1 ? best.i + 1 : null;
  if (at != null) {
    // 既存ノードの上ならそれを使う
    anchorOf.set(node.id, list[at]);
  } else {
    list.splice(best.i + 1, 0, vid);
    anchorOf.set(node.id, vid);
  }
}

// 線路網（無向）
const adj = new Map();
const link = (a, b) => {
  const pa = proj.toXY(coordOf.get(a));
  const pb = proj.toXY(coordOf.get(b));
  const d = Math.hypot(pb.x - pa.x, pb.y - pa.y);
  if (!adj.has(a)) adj.set(a, []);
  if (!adj.has(b)) adj.set(b, []);
  adj.get(a).push([b, d]);
  adj.get(b).push([a, d]);
};
for (const list of trackNodes.values()) for (let i = 0; i + 1 < list.length; i++) link(list[i], list[i + 1]);

function shortestPath(from, to) {
  const dist = new Map([[from, 0]]);
  const prev = new Map();
  const done = new Set();
  while (true) {
    let u = null;
    for (const [n, d] of dist) if (!done.has(n) && (u == null || d < dist.get(u))) u = n;
    if (u == null) return null;
    if (u === to) break;
    done.add(u);
    for (const [v, w] of adj.get(u) ?? []) {
      const nd = dist.get(u) + w;
      if (nd < (dist.get(v) ?? Infinity)) {
        dist.set(v, nd);
        prev.set(v, u);
      }
    }
  }
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0]));
  return path;
}

const anchorNodes = new Map([...anchorOf].map(([g, a]) => [a, g]));
const round7 = (v) => Math.round(v * 1e7) / 1e7;
const geoEdges = {};
const report = [];

for (const e of Object.values(graph.edges)) {
  const a = anchorOf.get(e.from);
  const b = anchorOf.get(e.to);
  if (a == null || b == null) continue;
  const path = shortestPath(a, b);
  if (!path) {
    errors.push(`${e.id}: ${e.from} → ${e.to} の経路が OSM の線路網に無い`);
    continue;
  }
  const others = path.slice(1, -1).filter((n) => anchorNodes.has(n));
  if (others.length) {
    errors.push(`${e.id}: 経路の途中に別のノード ${others.map((n) => anchorNodes.get(n)).join(', ')} がある`);
  }
  const pts = path.map((n) => proj.toXY(coordOf.get(n)));
  for (let i = 1; i + 1 < pts.length; i++) {
    const h1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const h2 = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    const turn = Math.abs(((h2 - h1 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * (180 / Math.PI);
    if (turn > MAX_TURN_DEG) errors.push(`${e.id}: OSM ノード ${path[i]} で ${turn.toFixed(0)}° 折れている`);
  }
  const coords = path.map((n) => coordOf.get(n).map(round7));
  const lengthM = Math.round(geoLength(coords) * 10) / 10;
  geoEdges[e.id] = { lengthM, coords };
  report.push(`${e.id.padEnd(10)} ${String(lengthM).padStart(7)} m  （配線図からの仮の長さ ${e.lengthM} m）`);
}

if (errors.length) {
  console.error(`地図データを作れなかった:\n  ${errors.join('\n  ')}`);
  process.exit(1);
}

const out = {
  attribution: osm.attribution,
  source: `OpenStreetMap（${osm.fetchedAt} 取得、src/data/tojo/osm/）から scripts/osm/build-geo.mjs で生成`,
  nodes: Object.fromEntries([...anchorOf].map(([g, a]) => [g, coordOf.get(a).map(round7)])),
  edges: geoEdges,
};
const body = JSON.stringify(out, (k, v) => (Array.isArray(v) && k !== '' ? JSON.stringify(v) : v), 1).replace(
  /"(\[.*?\])"/g,
  (_m, a) => a,
);
writeFileSync(OUT, body + '\n');
console.log(report.join('\n'));
console.log(`保存: ${OUT}`);
