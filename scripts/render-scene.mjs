// 区間全体を列車込みでヘッドレス描画する（動作確認用）。
//   実行: npm run render-scene -- [時刻秒...] [--lod 0|1|2]
//   出力: snapshots/scene-t<秒>-lod<n>.png
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
globalThis.React = React;
import { Resvg } from '@resvg/resvg-js';
import {
  tojoServices,
  tojoSpeedLimits,
  tokiwadaiKamiitabashiGraph as graph,
  tokiwadaiKamiitabashiSchematic as schematic,
} from '../src/data/tojo/index.ts';
import { SchematicSvg } from '../src/render/SchematicSvg.tsx';
import { simulateRoute } from '../src/sim/simulateRoute.ts';
import { trainLengthM } from '../src/types/train.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, 'snapshots');

const args = process.argv.slice(2);
const lodIdx = args.indexOf('--lod');
const lod = lodIdx >= 0 ? Number(args[lodIdx + 1]) : 2;
const times = args
  .filter((_, i) => lodIdx < 0 || (i !== lodIdx && i !== lodIdx + 1))
  .map(Number);
if (times.length === 0) times.push(0, 60, 125, 180);

const runs = tojoServices.map((svc) => ({
  svc,
  sim: simulateRoute(graph, svc.route, tojoSpeedLimits, {
    trainLengthM: trainLengthM(svc.train),
    entrySpeedKmh: svc.entrySpeedKmh,
    exitRunning: svc.exitRunning,
  }),
}));

mkdirSync(OUT_DIR, { recursive: true });
const { width, height } = schematic.world;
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
      { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${width} ${height}`, width, height },
      h(SchematicSvg, { graph, schematic, lod, trains }),
    ),
  );
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: 1400 },
    background: '#ffffff',
    font: { loadSystemFonts: true },
  })
    .render()
    .asPng();
  const out = resolve(OUT_DIR, `scene-t${t}-lod${lod}.png`);
  writeFileSync(out, png);
  console.log(`[render-scene] t=${t}s lod=${lod} trains=${trains.length} -> ${out}`);
}
