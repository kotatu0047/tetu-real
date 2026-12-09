import sharp from 'sharp';
const src = 'sample-img/kamiitabashi.png';
const meta = await sharp(src).metadata();
console.log('ref size', meta.width, meta.height);
const w = Math.round(meta.width * 0.5);
const h = Math.round(meta.height * 0.55);
await sharp(src)
  .extract({ left: 0, top: 0, width: w, height: h })
  .resize(w * 2)
  .png()
  .toFile('snapshots/ref-throat.png');
console.log('wrote snapshots/ref-throat.png', w, h);
