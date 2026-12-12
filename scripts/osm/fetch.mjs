// OpenStreetMap（Overpass API）から ときわ台〜上板橋 の線路・ホームを取得し、
// 必要な way だけを src/data/tojo/osm/tokiwadai-kamiitabashi.osm.json に保存する。
//   実行: node scripts/osm/fetch.mjs
// データは © OpenStreetMap contributors（ODbL）。表示時は出典を明記すること。
import { mkdirSync, writeFileSync } from 'node:fs';
import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// 接続先ごとの試行が既定 250ms だと遅い回線（WSL など）でタイムアウトするので延ばす
setDefaultAutoSelectFamilyAttemptTimeout(5000);

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(ROOT, 'src/data/tojo/osm/tokiwadai-kamiitabashi.osm.json');
const ENDPOINT = 'https://overpass-api.de/api/interpreter';

/** 取得範囲 [south, west, north, east] */
const BBOX = [35.755, 139.666, 35.767, 139.695];

/**
 * 使う way（OSM ID）。範囲内には中板橋の側線なども入るので明示して選ぶ。
 * ID が消えた・分割された場合は取得時にエラーにするので、ここを直す。
 */
const WAYS = {
  1564824625: 'down-main', // 下り本線（上板橋 2番線）
  198591363: 'up-main', // 上り本線（上板橋 4番線）
  185561285: 'down-loop', // 下副線（上板橋 1番線）
  222161788: 'up-loop', // 上副線（上板橋 3番線）
  185561288: 'crossover-west', // 渡り線 下り本線→上副線（池袋方）
  185561289: 'up-loop-east', // 上副線→上り本線（川越方）
  185561286: 'siding', // 引上線
  185561287: 'crossover-east', // 渡り線 下り本線→引上線（川越方）
  185301205: 'platform-tokiwadai',
  185561617: 'platform-kamiitabashi-12', // 1・2番線ホーム
  185561616: 'platform-kamiitabashi-34', // 3・4番線ホーム
};

/** 保存するタグ */
const KEEP_TAGS = [
  'railway',
  'name',
  'service',
  'usage',
  'railway:track_ref',
  'ref',
  'maxspeed',
  'gauge',
  'electrified',
  'public_transport',
];

const query = `[out:json][timeout:90];
(way["railway"="rail"](${BBOX});way["railway"="platform"](${BBOX});way["public_transport"="platform"](${BBOX}););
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
      return await res.json();
    } catch (err) {
      console.warn(`Overpass 取得失敗 (${attempt}/5): ${err.message}`);
      await new Promise((r) => setTimeout(r, 10_000 * attempt));
    }
  }
  throw new Error('Overpass API から取得できなかった');
}

const inBox = (p) => p.lat >= BBOX[0] && p.lat <= BBOX[2] && p.lon >= BBOX[1] && p.lon <= BBOX[3];
const round7 = (v) => Math.round(v * 1e7) / 1e7;

const data = await fetchOverpass();
const byId = new Map(data.elements.filter((e) => e.type === 'way').map((e) => [e.id, e]));

const ways = Object.entries(WAYS).map(([id, role]) => {
  const e = byId.get(Number(id));
  if (!e) throw new Error(`way ${id}（${role}）が取得結果に無い。OSM 側で変わった可能性がある`);
  // 範囲外へ長く延びる本線は範囲内の点だけ残す（範囲の 1 点外側まで含める）
  const keep = e.geometry.map((p, i, a) => inBox(p) || inBox(a[i - 1] ?? p) || inBox(a[i + 1] ?? p));
  const nodes = [];
  const coords = [];
  e.nodes.forEach((n, i) => {
    if (!keep[i]) return;
    nodes.push(n);
    coords.push([round7(e.geometry[i].lat), round7(e.geometry[i].lon)]);
  });
  const tags = Object.fromEntries(KEEP_TAGS.filter((k) => e.tags?.[k] != null).map((k) => [k, e.tags[k]]));
  return { id: e.id, role, tags, nodes, coords };
});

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
console.log(`保存: ${OUT}（${ways.length} way, ${ways.reduce((n, w) => n + w.coords.length, 0)} 点）`);
