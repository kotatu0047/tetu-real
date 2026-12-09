import { PNG } from 'pngjs';
import { readFileSync } from 'node:fs';

const png = PNG.sync.read(readFileSync('snapshots/kami-itabashi.ref-aligned.png'));
const { width, height, data } = png;
const isDark = (x, y) => {
  const i = (y * width + x) * 4;
  return data[i] < 110 && data[i + 1] < 110 && data[i + 2] < 110;
};

// 各行の暗ピクセル数（線路帯=上半分のみ）
const rows = [];
const bandH = Math.round(height * 0.55);
for (let y = 0; y < bandH; y++) {
  let c = 0;
  for (let x = 0; x < width; x++) if (isDark(x, y)) c++;
  rows.push(c);
}
// ピーク行（水平線）抽出
const peaks = [];
for (let y = 2; y < bandH - 2; y++) {
  if (rows[y] > width * 0.35 && rows[y] >= rows[y - 1] && rows[y] >= rows[y + 1]) {
    peaks.push({ y, c: rows[y] });
  }
}
console.log('strong horizontal rows (y:count):');
for (const p of peaks) console.log(`  ${p.y}: ${p.c}`);

// 各行の暗ピクセルの左右端（中程度の本数=待避/ホーム縁を含む）
console.log('rows count>150 with x-extent:');
for (let y = 0; y < bandH; y++) {
  if (rows[y] > 150) {
    let f = -1, l = -1;
    for (let x = 0; x < width; x++) if (isDark(x, y)) { if (f < 0) f = x; l = x; }
    console.log(`  y=${y} count=${rows[y]} x=[${f},${l}]`);
  }
}

// プラットフォーム矩形のおおよその左右端（暗ピクセルの最小/最大 x、帯内）
let minX = width, maxX = 0;
for (let y = 30; y < bandH - 30; y++) {
  for (let x = 0; x < width; x++) {
    if (isDark(x, y)) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
  }
}
console.log('dark x-range:', minX, maxX, 'width', width);
