import sharp from 'sharp';

const W = 433;
const H = 285;
const { data } = await sharp('sample-img/kamiitabashi.png')
  .resize(W, H, { fit: 'fill' })
  .grayscale()
  .raw()
  .toBuffer({ resolveWithObject: true });

// 中央スロート帯（x 60..380）で各行の暗ピクセル数
const x0 = 60;
const x1 = 380;
const rows = [];
for (let y = 0; y < H; y++) {
  let dark = 0;
  for (let x = x0; x < x1; x++) if (data[y * W + x] < 110) dark++;
  rows.push(dark);
}
const peaks = [];
for (let y = 2; y < H - 2; y++) {
  if (rows[y] >= 35 && rows[y] >= rows[y - 1] && rows[y] >= rows[y + 1]) {
    peaks.push(`${y}:${rows[y]}`);
  }
}
console.log('H=', H);
console.log('horizontal line rows (y:darkcount)');
console.log(peaks.join('  '));

console.log('--- profile y=30..180 (darkcount over x', x0, '..', x1, ') ---');
for (let y = 30; y <= 180; y += 2) {
  const bar = '#'.repeat(Math.round(rows[y] / 8));
  console.log(String(y).padStart(3), String(rows[y]).padStart(3), bar);
}

// 列方向: 上側プラットフォーム帯の暗列（左右端の検出用）
const py0 = 60;
const py1 = 120;
const cols = [];
for (let x = 0; x < W; x++) {
  let dark = 0;
  for (let y = py0; y < py1; y++) if (data[y * W + x] < 110) dark++;
  cols.push(dark);
}
const firstDark = cols.findIndex((c) => c > 5);
let lastDark = -1;
for (let x = W - 1; x >= 0; x--) if (cols[x] > 5) { lastDark = x; break; }
console.log('W=', W, 'draw x-range approx:', firstDark, '..', lastDark);

function lineXRange(yy) {
  let lo = -1;
  let hi = -1;
  for (let x = 0; x < W; x++) {
    if (data[yy * W + x] < 110) {
      if (lo < 0) lo = x;
      hi = x;
    }
  }
  return [lo, hi];
}
for (const yy of [35, 44, 62, 74, 94, 104, 114, 122, 132, 142, 150, 160]) {
  const [lo, hi] = lineXRange(yy);
  console.log(`y=${yy}: x ${lo}..${hi} (w=${hi - lo})`);
}
