// OSM の線形から、分岐器の番数とカーブ半径を推定し、エッジごとの制限速度の目安を出す。
//   実行: npm run osm:speeds [-- 区間ID]
//   出力: src/data/tojo/sections/<区間>.speeds.json（speedLimits.ts が読む）
//         docs/speed-estimate.md（推定の根拠。区間の設定 speedDoc）
//
// 推定方法（どちらも OSM の手描きの線形が元なので、目安にとどまる）
//  - 分岐器: 分岐点から L = 30 m 先での直線側と分岐側の離れ e から、リード曲線の半径を
//    R ≈ L² / (2e) とみなし、半径の近い番数に当てはめる。番数ごとの制限速度は一般的な目安。
//  - カーブ: 弦 120 m（無理なら 80 m）の 3 点で測った最小半径から
//    V = √((C + Cd) · R / 11.8)（狭軌、カント C = 105 mm、不足カント Cd = 75 mm）。
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LocalProjection, applyGeo } from '../../src/graph/geo.ts';
import { sectionFromArgs } from './sections.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const section = sectionFromArgs();
if (!section.speeds) throw new Error(`区間 ${section.id} は速度を推定しない（sections.mjs に speeds が無い）`);
const topology = (await import(pathToFileURL(resolve(ROOT, section.graphModule)).href))[section.graphExport];
const graph = applyGeo(topology, JSON.parse(readFileSync(resolve(ROOT, section.geo), 'utf8')));
const osm = JSON.parse(readFileSync(resolve(ROOT, section.osm), 'utf8'));
const OUT_JSON = resolve(ROOT, section.speeds);
const OUT_MD = section.speedDoc ? resolve(ROOT, section.speedDoc) : null;

/** 番数 → リード曲線半径の目安 [m]・分岐側の制限速度の目安 [km/h]（いずれも未確認の一般値） */
const TURNOUTS = [
  { no: 8, radiusM: 140, vmaxKmh: 25 },
  { no: 10, radiusM: 200, vmaxKmh: 35 },
  { no: 12, radiusM: 300, vmaxKmh: 45 },
  { no: 16, radiusM: 530, vmaxKmh: 60 },
];
const PROBE_M = 30;
const CANT_MM = 105;
const CANT_DEFICIENCY_MM = 75;
/** これより速い曲線制限は書かない（線区の最高速度で頭打ちになるため） */
const CURVE_REPORT_MAX_KMH = 110;

const rails = osm.ways.filter((w) => w.tags.railway === 'rail' || w.tags.railway === 'subway');
const proj = new LocalProjection(rails[0].coords[0]);
const xy = new Map();
const adj = new Map();
/** ノード → そのノードを途中に含む way の、前後のノード */
const throughOf = new Map();
for (const w of rails) {
  w.nodes.forEach((n, i) => {
    xy.set(n, proj.toXY(w.coords[i]));
    if (i > 0 && i + 1 < w.nodes.length) throughOf.set(n, [...(throughOf.get(n) ?? []), [w.nodes[i - 1], w.nodes[i + 1]]]);
  });
  for (let i = 0; i + 1 < w.nodes.length; i++) {
    const [a, b] = [w.nodes[i], w.nodes[i + 1]];
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    if (a === b || adj.get(a).includes(b)) continue;
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
}

const heading = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
const angDiff = (h1, h2) => Math.abs(((h1 - h2 + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);

/** start から first の方向へ、分岐ではまっすぐな方を選びながら L [m] 進んだ点 */
function walk(start, first, L) {
  let [prev, cur, acc] = [start, first, 0];
  for (;;) {
    const a = xy.get(prev);
    const b = xy.get(cur);
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (acc + seg >= L) {
      const t = (L - acc) / seg;
      return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
    }
    acc += seg;
    const h = heading(a, b);
    const next = adj.get(cur).filter((n) => n !== prev);
    if (!next.length) return b;
    next.sort((m, n) => angDiff(heading(b, xy.get(m)), h) - angDiff(heading(b, xy.get(n)), h));
    [prev, cur] = [cur, next[0]];
  }
}

// ---- 分岐器 -------------------------------------------------------------
const anchorName = new Map(
  Object.values(graph.nodes)
    .filter((n) => n.osm && 'osmNode' in n.osm)
    .map((n) => [n.osm.osmNode, n.id]),
);
// 配線グラフのエッジが通る OSM ノードだけを調べる（範囲内の側線群などは除く）
const keyOf = (c) => `${c[0].toFixed(7)},${c[1].toFixed(7)}`;
const nodeAtCoord = new Map(rails.flatMap((w) => w.nodes.map((n, i) => [keyOf(w.coords[i]), n])));
const usedNodes = new Set(Object.values(graph.edges).flatMap((e) => e.geoLine.map((c) => nodeAtCoord.get(keyOf(c)))));
const turnouts = [];
for (const [node, nbrs] of adj) {
  if (nbrs.length !== 3 || !usedNodes.has(node)) continue;
  const p = xy.get(node);
  const tips = nbrs.map((n) => ({ first: n, at: walk(node, n, PROBE_M) }));
  tips.forEach((t) => (t.h = heading(p, t.at)));
  // 直線側: 分岐点を途中に含む way があればその前後（OSM では本線が分岐点で切れずに続く）。
  // 無ければ向きが最も反対の 2 本
  let best = null;
  const through = throughOf.get(node);
  if (through?.length === 1) {
    const [i, j] = through[0].map((n) => nbrs.indexOf(n));
    best = { i, j };
  } else {
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const d = angDiff(tips[i].h, tips[j].h);
        if (!best || d > best.d) best = { d, i, j };
      }
  }
  const div = tips[3 - best.i - best.j];
  // 分岐側と同じ側へ延びる直線側
  const straight = [tips[best.i], tips[best.j]].sort((a, b) => angDiff(a.h, div.h) - angDiff(b.h, div.h))[0];
  const e = Math.hypot(div.at.x - straight.at.x, div.at.y - straight.at.y);
  const radiusM = (PROBE_M * PROBE_M) / (2 * e);
  const std = TURNOUTS.reduce((a, b) =>
    Math.abs(Math.log(b.radiusM / radiusM)) < Math.abs(Math.log(a.radiusM / radiusM)) ? b : a,
  );
  turnouts.push({ node, name: anchorName.get(node) ?? String(node), divFirst: div.first, e, radiusM, no: std.no, vmaxKmh: std.vmaxKmh });
}

// 分岐側を通るエッジに番数の制限速度を付ける
const edgeTurnout = new Map();
for (const e of Object.values(graph.edges)) {
  const ids = e.geoLine.map((c) => nodeAtCoord.get(keyOf(c)));
  for (const t of turnouts) {
    ids.forEach((id, k) => {
      if (id !== t.node) return;
      if (ids[k - 1] === t.divFirst || ids[k + 1] === t.divFirst) {
        const list = edgeTurnout.get(e.id) ?? [];
        list.push(t);
        edgeTurnout.set(e.id, list);
      }
    });
  }
}

// ---- カーブ -------------------------------------------------------------
function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    for (let t = step - carry; t <= L; t += step) out.push({ x: a.x + ((b.x - a.x) * t) / L, y: a.y + ((b.y - a.y) * t) / L });
    carry = (carry + L) % step;
  }
  return out;
}
function circumradius(a, b, c) {
  const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  if (Math.abs(cross) < 1e-9) return Infinity;
  const [A, B, C] = [Math.hypot(b.x - c.x, b.y - c.y), Math.hypot(a.x - c.x, a.y - c.y), Math.hypot(a.x - b.x, a.y - b.y)];
  return (A * B * C) / (2 * Math.abs(cross));
}
const curveVmax = (R) => Math.sqrt(((CANT_MM + CANT_DEFICIENCY_MM) * R) / 11.8);

const rows = Object.values(graph.edges).map((e) => {
  const pts = resample(e.geoLine.map((c) => proj.toXY(c)), 2);
  let curve = null;
  for (const chord of [120, 80]) {
    const half = chord / 4;
    if (pts.length <= 2 * half) continue;
    let minR = Infinity;
    for (let i = half; i + half < pts.length; i++) minR = Math.min(minR, circumradius(pts[i - half], pts[i], pts[i + half]));
    curve = { chord, radiusM: minR, vmaxKmh: curveVmax(minR) };
    break;
  }
  const tos = edgeTurnout.get(e.id) ?? [];
  const turnoutVmax = tos.length ? Math.min(...tos.map((t) => t.vmaxKmh)) : null;
  // 役割ごとの既定値（本線 100 km/h など）より速い曲線制限は書かない
  const curveLimit =
    curve && curve.vmaxKmh < Math.min(CURVE_REPORT_MAX_KMH, e.defaultVmaxKmh ?? Infinity)
      ? Math.floor(curve.vmaxKmh / 5) * 5
      : null;
  const limits = [turnoutVmax, curveLimit].filter((v) => v != null);
  return { e, curve, tos, vmaxKmh: limits.length ? Math.min(...limits) : null };
});

const speeds = Object.fromEntries(rows.filter((r) => r.vmaxKmh != null).map((r) => [r.e.id, r.vmaxKmh]));
writeFileSync(
  OUT_JSON,
  JSON.stringify({ source: 'scripts/osm/estimate-speeds.mjs（OSM の線形からの推定。docs/speed-estimate.md）', vmaxKmh: speeds }, null, 1) + '\n',
);

const fmtR = (r) => (Number.isFinite(r) ? `${Math.round(r)} m` : '直線');
const md = [
  `# 制限速度の推定（${section.name}）`,
  '',
  '`npm run osm:speeds` が OpenStreetMap の線形（© OpenStreetMap contributors）から生成。**目安であり、実際の制限速度ではない。**',
  '',
  '## 方法',
  '',
  `- 分岐器: 分岐点から ${PROBE_M} m 先での直線側と分岐側の離れ e から、リード曲線の半径を R ≈ L²/(2e) とみなし、半径が近い番数に当てはめる`,
  `- 番数ごとの目安: ${TURNOUTS.map((t) => `${t.no}番 R≈${t.radiusM} m → ${t.vmaxKmh} km/h`).join('、')}（一般的な値。東武の実際の値は未確認）`,
  `- カーブ: 弦 120 m（エッジが短いときは 80 m）で測った最小半径 R から V = √((C + Cd)·R / 11.8)、C = ${CANT_MM} mm、Cd = ${CANT_DEFICIENCY_MM} mm。${CURVE_REPORT_MAX_KMH} km/h 以上は制限なしとする`,
  '- OSM の線形は 10〜30 m おきの点を手で置いたもので、30 m 先の離れは ±0.5 m 程度ずれうる。番数は前後 1 段階ずれる可能性がある',
  '',
  '## 分岐器',
  '',
  '| 分岐点 | 30 m 先の離れ | 推定半径 | 推定番数 | 分岐側の目安 |',
  '|---|---|---|---|---|',
  ...turnouts.map((t) => `| ${t.name} | ${t.e.toFixed(2)} m | ${Math.round(t.radiusM)} m | ${t.no}番 | ${t.vmaxKmh} km/h |`),
  '',
  '## エッジごとの結果',
  '',
  '| エッジ | 長さ | 最小半径（弦） | 曲線の目安 | 分岐側で通る分岐器 | 採用 |',
  '|---|---|---|---|---|---|',
  ...rows.map(
    ({ e, curve, tos, vmaxKmh }) =>
      `| ${e.id} | ${e.lengthM} m | ${curve ? `${fmtR(curve.radiusM)}（${curve.chord} m）` : '—（短い）'} | ${
        curve ? (curve.vmaxKmh >= CURVE_REPORT_MAX_KMH ? '制限なし' : `${Math.floor(curve.vmaxKmh)} km/h`) : '—'
      } | ${tos.map((t) => `${t.name}（${t.no}番）`).join('、') || '—'} | ${vmaxKmh ?? '—'} |`,
  ),
  '',
].join('\n');
if (OUT_MD) writeFileSync(OUT_MD, md);
console.log(`保存: ${OUT_JSON}${OUT_MD ? `、${OUT_MD}` : ''}（分岐器 ${turnouts.length}、制限のあるエッジ ${Object.keys(speeds).length}）`);
