// OpenStreetMap（Overpass API）から区間の線路・ホームを取得し、必要な way だけを
// src/data/tojo/osm/<区間>.osm.json に保存する。区間の設定は sections.mjs。
//   実行: npm run osm:fetch [-- 区間ID]
// データは © OpenStreetMap contributors（ODbL）。表示時は出典を明記すること。
import { mkdirSync, writeFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sectionFromArgs } from './sections.mjs';

// 接続先ごとの試行が既定 250ms だと遅い回線（WSL など）でタイムアウトするので延ばす
setDefaultAutoSelectFamilyAttemptTimeout(5000);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const ENDPOINT = 'https://overpass-api.de/api/interpreter';
const section = sectionFromArgs();
const OUT = resolve(ROOT, section.osm);
const BBOX = section.bbox;

/** 保存するタグ */
const KEEP_TAGS = [
  'railway',
  'name',
  'operator',
  'service',
  'usage',
  'railway:track_ref',
  'ref',
  'maxspeed',
  'gauge',
  'electrified',
  'public_transport',
];
/** ホームとみなす距離：輪郭の点の 6 割以上がこの距離 [m] 以内に線路を持つ */
const PLATFORM_NEAR_M = 8;

const extraBoxes = section.select.extraBoxes ?? [];
const query = `[out:json][timeout:180];
(way["railway"="rail"](${BBOX});
 way["railway"="platform"](${BBOX});
 way["public_transport"="platform"](${BBOX});
 ${extraBoxes.map((b) => `way["railway"="subway"](${b});`).join('\n ')}
);
out body geom;`;

async function fetchOverpass() {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'tetu-real-osm-fetch' },
        body: new URLSearchParams({ data: query }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      if (json.remark) throw new Error(`Overpass: ${json.remark}`);
      return json;
    } catch (err) {
      console.warn(`Overpass 取得失敗 (${attempt}/5): ${err.message}`);
      await new Promise((r) => setTimeout(r, 10_000 * attempt));
    }
  }
  throw new Error('Overpass API から取得できなかった');
}

const inBox = (box) => (p) => p.lat >= box[0] && p.lat <= box[2] && p.lon >= box[1] && p.lon <= box[3];
const round7 = (v) => Math.round(v * 1e7) / 1e7;
const isRail = (e) => e.tags?.railway === 'rail' || e.tags?.railway === 'subway';

/** way を範囲 box の内側（と 1 点外側）だけに切り詰めて保存形式にする */
function toOut(e, role, box) {
  const inside = inBox(box);
  const keep = e.geometry.map((p, i, a) => inside(p) || inside(a[i - 1] ?? p) || inside(a[i + 1] ?? p));
  const nodes = [];
  const coords = [];
  e.nodes.forEach((n, i) => {
    if (!keep[i]) return;
    nodes.push(n);
    coords.push([round7(e.geometry[i].lat), round7(e.geometry[i].lon)]);
  });
  const tags = Object.fromEntries(KEEP_TAGS.filter((k) => e.tags?.[k] != null).map((k) => [k, e.tags[k]]));
  return { id: e.id, role, tags, nodes, coords };
}

/** way を ID で明示して選ぶ */
function selectByIds(elements, ids) {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return Object.entries(ids).map(([id, role]) => {
    const e = byId.get(Number(id));
    if (!e) throw new Error(`way ${id}（${role}）が取得結果に無い。OSM 側で変わった可能性がある`);
    return toOut(e, role, BBOX);
  });
}

/** 線路名・事業者名で選び、つながる名前のない線路を足す */
function selectByLine(elements, pattern) {
  const rails = elements.filter((e) => e.tags?.railway === 'rail');
  const named = (e) => pattern.test(e.tags?.name ?? '') || pattern.test(e.tags?.operator ?? '');
  const unnamed = (e) => !e.tags?.name && !e.tags?.operator;
  const chosen = new Set(rails.filter(named).map((e) => e.id));
  const chosenNodes = new Set(rails.filter((e) => chosen.has(e.id)).flatMap((e) => e.nodes));
  for (let changed = true; changed; ) {
    changed = false;
    for (const e of rails) {
      if (chosen.has(e.id) || !unnamed(e) || !e.nodes.some((n) => chosenNodes.has(n))) continue;
      chosen.add(e.id);
      e.nodes.forEach((n) => chosenNodes.add(n));
      changed = true;
    }
  }
  const out = rails.filter((e) => chosen.has(e.id)).map((e) => toOut(e, 'rail', BBOX));
  for (const box of extraBoxes) {
    for (const e of elements) {
      if (e.tags?.railway !== 'subway' || !e.geometry.some(inBox(box))) continue;
      out.push(toOut(e, 'subway', box));
    }
  }
  return out.filter((w) => w.nodes.length >= 2);
}

/** 選んだ線路に沿うホームだけを残す */
function selectPlatforms(elements, railWays) {
  const lat0 = (BBOX[0] + BBOX[2]) / 2;
  const kx = 111_320 * Math.cos((lat0 * Math.PI) / 180);
  const xy = ([lat, lon]) => [lon * kx, lat * 111_320];
  const segs = railWays.flatMap((w) => w.coords.slice(1).map((c, i) => [xy(w.coords[i]), xy(c)]));
  const near = (p) =>
    segs.some(([a, b]) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) <= PLATFORM_NEAR_M;
    });
  return elements
    .filter((e) => !isRail(e) && (e.tags?.railway === 'platform' || e.tags?.public_transport === 'platform'))
    .filter((e) => e.geometry?.length >= 3)
    .filter((e) => {
      const pts = e.geometry.map((g) => xy([g.lat, g.lon]));
      return pts.filter(near).length >= pts.length * 0.6;
    })
    .map((e) => toOut(e, 'platform', BBOX));
}

const data = await fetchOverpass();
const elements = data.elements.filter((e) => e.type === 'way');
let ways;
if (section.select.ways) {
  ways = selectByIds(elements, section.select.ways);
} else {
  const rails = selectByLine(elements, section.select.line);
  ways = [...rails, ...selectPlatforms(elements, rails)];
}

const out = {
  attribution: '© OpenStreetMap contributors',
  license: 'ODbL 1.0 (https://opendatacommons.org/licenses/odbl/)',
  source: `${ENDPOINT} (Overpass API)`,
  fetchedAt: new Date().toISOString().slice(0, 10),
  bbox: BBOX,
  ways,
};

mkdirSync(dirname(OUT), { recursive: true });
// 配列は 1 行にまとめ、差分を読みやすくする
const body = JSON.stringify(out, (k, v) => (Array.isArray(v) && k !== 'ways' ? `@@${JSON.stringify(v)}@@` : v), 1)
  .replace(/"@@(.*?)@@"/g, (_m, a) => a.replace(/\\"/g, '"'));
writeFileSync(OUT, body + '\n');
const count = (role) => ways.filter((w) => w.role === role).length;
console.log(
  `保存: ${OUT}（線路 ${count('rail')}・地下鉄 ${count('subway')}・ホーム ${count('platform')} way, ` +
    `${ways.reduce((n, w) => n + w.coords.length, 0)} 点）`,
);
