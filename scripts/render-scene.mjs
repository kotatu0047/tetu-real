// 配線図を列車込みでヘッドレス描画する（動作確認用）。
//   実行: npm run render-scene -- [時刻秒...] [--lod 0|1|2] [--x 開始:終了]
//   --x は描く範囲（世界座標の x）。省略時は全体
//   出力: snapshots/scene-t<秒>-lod<n>[-x<開始>].png
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
globalThis.React = React;
import { Resvg } from '@resvg/resvg-js';
import {
  ikebukuroShikiGraph as graph,
  ikebukuroShikiSchematic as schematic,
  tojoServices,
  tojoSpeedLimits,
} from '../src/data/tojo/index.ts';
import { SchematicSvg } from '../src/render/SchematicSvg.tsx';
import { simulateRoute } from '../src/sim/simulateRoute.ts';
import { trainLengthM } from '../src/types/train.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'snapshots');

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
};
const lod = Number(opt('--lod') ?? 2);
const xRange = opt('--x')?.split(':').map(Number) ?? null;
const times = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')).map(Number);
if (times.length === 0) times.push(0, 300, 600);

const runs = tojoServices.map((svc) => ({
  svc,
  sim: simulateRoute(graph, svc.route, tojoSpeedLimits, {
    trainLengthM: trainLengthM(svc.train),
    entrySpeedKmh: svc.entrySpeedKmh,
    exitRunning: svc.exitRunning,
  }),
}));

mkdirSync(OUT_DIR, { recursive: true });
const { height } = schematic.world;
const [x0, x1] = xRange ?? [0, schematic.world.width];
const width = x1 - x0;
for (const t of times) {
  const trains = runs.flatMap(({ svc, sim }) => {
    const local = t - svc.departSec;
    if (local < 0 && svc.entrySpeedKmh != null) return [];
    if (local > sim.durationSec && svc.exitRunning) return [];
    return [
      {
        id: svc.id,
        spec: svc.train,
        direction: svc.direction,
        geometry: sim.geometry,
        headM: sim.stateAt(local).headM,
      },
    ];
  });
  const svg = renderToStaticMarkup(
    h(
      'svg',
      { xmlns: 'http://www.w3.org/2000/svg', viewBox: `${x0} 0 ${width} ${height}`, width, height },
      h(SchematicSvg, { graph, schematic, lod, trains }),
    ),
  );
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: Math.min(2600, Math.max(1400, width / 2)) },
    background: '#ffffff',
    font: { loadSystemFonts: true },
  })
    .render()
    .asPng();
  const out = resolve(OUT_DIR, `scene-t${t}-lod${lod}${xRange ? `-x${x0}` : ''}.png`);
  writeFileSync(out, png);
  console.log(`[render-scene] t=${t}s lod=${lod} trains=${trains.length} -> ${out}`);
}
