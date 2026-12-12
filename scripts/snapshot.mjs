// 配線グラフの整合性を確かめ、上板橋の配線図（ときわ台〜上板橋の区間）を参照画像と同じ座標系で
// ヘッドレス描画して、重ね合わせ／差分を出力する。
//   実行: npm run snapshot
//   出力: snapshots/kami-itabashi.current.png / .overlay.png / .diff.png
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as React from 'react';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

// SchematicSvg.tsx は classic JSX 変換時に bare `React` を参照するため、
// tsx の変換モードに依存せず動くようグローバルへ注入しておく。
globalThis.React = React;
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import {
  KI_REF,
  ikebukuroShikiGraph,
  tokiwadaiKamiitabashiGraph,
  tokiwadaiKamiitabashiSchematic,
} from '../src/data/tojo/index.ts';
import { SchematicSvg } from '../src/render/SchematicSvg.tsx';
import { validateGraph } from '../src/graph/build.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const OUT_DIR = resolve(ROOT, 'snapshots');
const REF_PATH = resolve(ROOT, 'sample-img/kamiitabashi.png');
const LOD = 2;

// 校正: 参照画像の 1px = 世界座標 KI_REF.scale、原点 (KI_REF.x, KI_REF.y)。
// 比較するのは参照画像の上部（線路帯）だけ。下部の駅名文字・境界線は描画対象外。
const BAND_PX = 140;
const REGION = {
  x: KI_REF.x,
  y: KI_REF.y,
  w: KI_REF.widthPx * KI_REF.scale,
  h: BAND_PX * KI_REF.scale,
};
// 出力は世界座標 1:1（= 参照画像を等倍率で KI_REF.scale 倍に拡大）
const OUT_W = REGION.w;
const OUT_H = REGION.h;

function renderSvg() {
  return renderToStaticMarkup(
    h(
      'svg',
      {
        xmlns: 'http://www.w3.org/2000/svg',
        viewBox: `${REGION.x} ${REGION.y} ${REGION.w} ${REGION.h}`,
        width: OUT_W,
        height: OUT_H,
      },
      h(SchematicSvg, {
        graph: tokiwadaiKamiitabashiGraph,
        schematic: tokiwadaiKamiitabashiSchematic,
        lod: LOD,
        labels: false,
      }),
    ),
  );
}

function svgToPng(svg) {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: OUT_W },
    background: '#ffffff',
    font: { loadSystemFonts: true },
  });
  return resvg.render().asPng();
}

// 自分の描画を赤系に着色した SVG（オーバーレイ比較用）
function tintRed(svg) {
  return svg
    .replaceAll('#000000', '#dd0000')
    .replaceAll('#000', '#dd0000')
    .replaceAll('#111', '#dd0000')
    .replaceAll('#222', '#dd0000')
    .replaceAll('#444', '#dd6666')
    .replaceAll('#666', '#dd6666')
    .replaceAll('#888', '#ee9999')
    .replaceAll('#bdbdbd', '#ffd6d6')
    .replaceAll('#c8c8c8', '#ffd6d6');
}

// 参照画像の線路帯を切り出し、等倍率で OUT キャンバスに合わせる（白背景・不透明）
async function refAlignedBuffer() {
  return sharp(REF_PATH)
    .extract({ left: 0, top: 0, width: KI_REF.widthPx, height: BAND_PX })
    .resize(OUT_W, OUT_H, { fit: 'fill', kernel: 'nearest' })
    .flatten({ background: '#ffffff' })
    .png()
    .toBuffer();
}

// 自分の描画=赤、参照=黒（乗算合成）。ずれが赤線と黒線の食い違いで分かる。
async function overlayBuffer(redRenderPng, refPng) {
  return sharp(redRenderPng)
    .composite([{ input: refPng, left: 0, top: 0, blend: 'multiply' }])
    .png()
    .toBuffer();
}

function diff(currentPng, refPng) {
  const a = PNG.sync.read(currentPng);
  const b = PNG.sync.read(refPng);
  const { width, height } = a;
  const out = new PNG({ width, height });
  const mismatched = pixelmatch(a.data, b.data, out.data, width, height, {
    threshold: 0.15,
    includeAA: false,
  });
  return { png: PNG.sync.write(out), mismatched, total: width * height };
}

async function main() {
  // アプリの区間（池袋〜志木）と、比較に使う ときわ台〜上板橋 の両方を確かめる
  const issues = [
    ...validateGraph(ikebukuroShikiGraph).map((m) => `池袋〜志木: ${m}`),
    ...validateGraph(tokiwadaiKamiitabashiGraph).map((m) => `ときわ台〜上板橋: ${m}`),
  ];
  if (issues.length) {
    console.error('[snapshot] graph validation failed:\n' + issues.join('\n'));
    process.exit(1);
  }
  mkdirSync(OUT_DIR, { recursive: true });

  const svg = renderSvg();
  writeFileSync(resolve(OUT_DIR, 'kami-itabashi.current.svg'), svg);

  const currentPng = svgToPng(svg);
  writeFileSync(resolve(OUT_DIR, 'kami-itabashi.current.png'), currentPng);

  if (!existsSync(REF_PATH)) {
    console.log('[snapshot] 参照画像 sample-img/kamiitabashi.png が無いため描画のみ出力（比較は省略）');
    console.log('[snapshot] -> snapshots/kami-itabashi.current.png');
    return;
  }
  const refPng = await refAlignedBuffer();
  writeFileSync(resolve(OUT_DIR, 'kami-itabashi.ref-aligned.png'), refPng);

  const redPng = svgToPng(tintRed(svg));
  const overlay = await overlayBuffer(redPng, refPng);
  writeFileSync(resolve(OUT_DIR, 'kami-itabashi.overlay.png'), overlay);

  const { png: diffPng, mismatched, total } = diff(currentPng, refPng);
  writeFileSync(resolve(OUT_DIR, 'kami-itabashi.diff.png'), diffPng);

  const ratio = ((mismatched / total) * 100).toFixed(2);
  console.log(`[snapshot] ${OUT_W}x${OUT_H} lod=${LOD}`);
  console.log(`[snapshot] diff: ${mismatched}/${total} px (${ratio}%)`);
  console.log('[snapshot] -> snapshots/kami-itabashi.{current,overlay,diff}.png');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
