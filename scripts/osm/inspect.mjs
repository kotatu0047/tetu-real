// 配線データを作るための下調べ用。OSM の線路を「線路に沿った距離 s × 横方向のずれ l」に
// 伸ばした帯図（PNG）と、分岐点・行き止まりの一覧を snapshots/osm-<区間>/ に書き出す。
//   実行: npm run osm:inspect [-- 区間ID]
// 帯図は横 1.6 px/m、縦（横方向のずれ）を 7 倍に拡大して描く。l は池袋から見て左（下り線側）が正。
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { LocalProjection } from '../../src/graph/geo.ts';
import { sectionFromArgs } from './sections.mjs';
import { buildAxis, railNetwork } from './lib.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const section = sectionFromArgs();
const osm = JSON.parse(readFileSync(resolve(ROOT, section.osm), 'utf8'));
const OUT_DIR = resolve(ROOT, `snapshots/osm-${section.id}`);
mkdirSync(OUT_DIR, { recursive: true });

const proj = new LocalProjection(section.axis[0]);
const net = railNetwork(osm, proj);
const axis = buildAxis(net, section.axis.map((c) => proj.toXY(c)));
const sl = new Map([...net.xy].map(([n, p]) => [n, axis.locate(p)]));

// ---- 分岐点・行き止まりの一覧 --------------------------------------------
const lines = [];
const wayLabel = (w) =>
  `w${w.id}${w.role === 'subway' ? '(M)' : ''}${w.tags.service ? `[${w.tags.service}]` : ''}`;
for (const [n, nbrs] of [...net.adj].sort((a, b) => sl.get(a[0]).s - sl.get(b[0]).s)) {
  if (nbrs.length === 2) continue;
  const here = sl.get(n);
  const arms = nbrs.map((m) => {
    const far = net.walkFrom(n, m, 25);
    const q = axis.locate(far);
    return `${q.s < here.s ? '←' : '→'}${(q.l - here.l >= 0 ? '+' : '') + (q.l - here.l).toFixed(1)} ${wayLabel(net.wayOf(n, m))}`;
  });
  lines.push(`${String(n).padEnd(12)} s=${here.s.toFixed(0).padStart(6)} l=${here.l.toFixed(1).padStart(6)}  ${nbrs.length === 1 ? '行き止まり' : '分岐'}  ${arms.join(' / ')}`);
}
writeFileSync(resolve(OUT_DIR, 'junctions.txt'), lines.join('\n') + '\n');

// ---- ホームの両端（ホームに沿う線路の上の点）-------------------------------
// 線路の各区間（way の隣り合う 2 点）に、ホームの輪郭の点を射影して、6 m 以内にある範囲を求める
const plat = [];
const railWays = osm.ways.filter((w) => w.role !== 'platform');
const r7 = (v) => Math.round(v * 1e7) / 1e7;
for (const p of osm.ways.filter((w) => w.role === 'platform')) {
  const pts = p.coords.map((c) => proj.toXY(c));
  const sMid = axis.locate(pts.reduce((a, q) => ({ x: a.x + q.x / pts.length, y: a.y + q.y / pts.length }), { x: 0, y: 0 }));
  plat.push(`P${p.id} s=${sMid.s.toFixed(0)} l=${sMid.l.toFixed(1)} ${p.tags.ref ?? ''} ${p.tags.name ?? ''}`);
  for (const w of railWays) {
    // way に沿った距離で、ホームの点が 6 m 以内に入る範囲
    const cum = [0];
    const wp = w.coords.map((c) => proj.toXY(c));
    for (let i = 1; i < wp.length; i++) cum.push(cum[i - 1] + Math.hypot(wp[i].x - wp[i - 1].x, wp[i].y - wp[i - 1].y));
    let lo = Infinity;
    let hi = -Infinity;
    let side = 0;
    let dMin = Infinity;
    for (const q of pts) {
      let best = null;
      for (let i = 0; i + 1 < wp.length; i++) {
        const a = wp[i];
        const b = wp[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const L2 = dx * dx + dy * dy || 1;
        const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / L2;
        if (t < -0.01 || t > 1.01) continue;
        const tt = Math.max(0, Math.min(1, t));
        const d = Math.hypot(q.x - a.x - tt * dx, q.y - a.y - tt * dy);
        if (!best || d < best.d) best = { d, u: cum[i] + tt * Math.sqrt(L2), cr: dx * (q.y - a.y) - dy * (q.x - a.x) };
      }
      if (best && best.d <= 6) {
        lo = Math.min(lo, best.u);
        hi = Math.max(hi, best.u);
        side += Math.sign(best.cr);
        dMin = Math.min(dMin, best.d);
      }
    }
    if (!(hi - lo > 20)) continue;
    const at = (u) => {
      let i = 0;
      while (i + 2 < cum.length && cum[i + 1] < u) i++;
      const t = (u - cum[i]) / (cum[i + 1] - cum[i] || 1);
      const q = { x: wp[i].x + t * (wp[i + 1].x - wp[i].x), y: wp[i].y + t * (wp[i + 1].y - wp[i].y) };
      return { q, ll: proj.toLatLon(q).map(r7) };
    };
    const ends = [at(lo), at(hi)].sort((a, b) => axis.locate(a.q).s - axis.locate(b.q).s);
    plat.push(
      `   w${w.id}${w.role === 'subway' ? '(M)' : ''}  ${(hi - lo).toFixed(0)} m  最短 ${dMin.toFixed(1)} m  ` +
        ends.map((e) => { const q = axis.locate(e.q); return `s=${q.s.toFixed(0)} l=${q.l.toFixed(1)} [${e.ll.join(', ')}]`; }).join('  〜  '),
    );
  }
}
writeFileSync(resolve(OUT_DIR, 'platforms.txt'), plat.join('\n') + '\n');

// ---- 帯図 ---------------------------------------------------------------
const XS = 1.6;
const YS = 7;
const W = 2600;
const H = 820;
const WIN = W / XS;
const colors = ['#c00', '#06c', '#080', '#a0a', '#c60', '#088', '#660', '#555'];
const platforms = osm.ways.filter((w) => w.role === 'platform').map((w) => ({ w, q: w.coords.map((c) => axis.locate(proj.toXY(c))) }));
const rails = osm.ways.filter((w) => w.role !== 'platform');
let k = 0;
for (let left = -200; left < axis.length; left += WIN * 0.85, k++) {
  const right = left + WIN;
  const P = (q) => [(q.s - left) * XS, H / 2 - q.l * YS];
  const inr = (q) => q.s > left - 30 && q.s < right + 30 && Math.abs(q.l) < 60;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%" fill="#fff"/>`;
  for (const { w, q } of platforms) {
    if (!q.some(inr)) continue;
    const pts = q.map(P);
    svg += `<polygon points="${pts.map((v) => v.join(',')).join(' ')}" fill="#ddd" stroke="#999"/>`;
    const c = pts.reduce((a, v) => [a[0] + v[0] / pts.length, a[1] + v[1] / pts.length], [0, 0]);
    svg += `<text x="${c[0]}" y="${c[1] + 3}" font-size="10" fill="#555">P${w.id}</text>`;
  }
  rails.forEach((w, i) => {
    const q = w.nodes.map((n) => sl.get(n));
    if (!q.some(inr)) return;
    const pts = q.map(P);
    const col = w.role === 'subway' ? '#aaa' : colors[i % colors.length];
    svg += `<polyline points="${pts.map((v) => v.join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="2"/>`;
    const vis = pts.filter((_, j) => inr(q[j]));
    const m = vis[Math.floor(vis.length / 2)];
    svg += `<text x="${m[0]}" y="${m[1] - 3}" font-size="10" fill="${col}">${wayLabel(w)}</text>`;
  });
  for (const [n, nbrs] of net.adj) {
    if (nbrs.length === 2) continue;
    const q = sl.get(n);
    if (!inr(q)) continue;
    const [x, y] = P(q);
    svg += `<circle cx="${x}" cy="${y}" r="3" fill="${nbrs.length >= 3 ? '#000' : '#f0f'}"/><text x="${x + 2}" y="${y + 11}" font-size="9">${n}</text>`;
  }
  for (let s = Math.ceil(left / 100) * 100; s < right; s += 100) {
    svg += `<line x1="${(s - left) * XS}" y1="${H - 18}" x2="${(s - left) * XS}" y2="${H}" stroke="#000"/><text x="${(s - left) * XS + 2}" y="${H - 6}" font-size="10">${s}</text>`;
  }
  for (let l = -50; l <= 50; l += 10) svg += `<text x="2" y="${H / 2 - l * YS}" font-size="9" fill="#999">${l}</text>`;
  svg += `<text x="10" y="20" font-size="16">s=${left.toFixed(0)}..${right.toFixed(0)}</text></svg>`;
  writeFileSync(resolve(OUT_DIR, `strip-${String(k).padStart(2, '0')}.png`), new Resvg(svg).render().asPng());
}
console.log(`書き出し: ${OUT_DIR}（帯図 ${k} 枚、junctions.txt）`);
