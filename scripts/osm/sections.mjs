// OSM から作る区間の一覧。fetch.mjs・build-geo.mjs・estimate-speeds.mjs が読む。
//   各スクリプトは引数で区間 ID を受け取る（省略時は DEFAULT_SECTION）。
//
//  - bbox: Overpass で取得する範囲 [south, west, north, east]
//  - select:
//      { ways: { id: role } }        … 使う way を ID で明示する（role 名はノードの track 指定に使う）
//      { line: /正規表現/, extraBoxes } … 線路名・事業者名が一致する way と、そこにつながる名前のない
//                                       線路（渡り線・側線など）を集める。extraBoxes の範囲は
//                                       地下鉄（railway=subway）も含める（和光市の有楽町線など）
export const DEFAULT_SECTION = 'ikebukuro-shiki';

export const SECTIONS = {
  'ikebukuro-shiki': {
    name: '池袋〜志木',
    bbox: [35.725, 139.55, 35.836, 139.72],
    // 線路に沿った距離（キロ程の代わり）を測る軸の始点・終点。inspect.mjs が使う
    axis: [
      [35.7296, 139.7105],
      [35.8335, 139.5585],
    ],
    select: {
      line: /東上|東武/,
      // 和光市の東京メトロ有楽町線・副都心線（東上線との接続部と検車区への入口だけ使う）
      extraBoxes: [[35.7835, 139.603, 35.7915, 139.6225]],
    },
    osm: 'src/data/tojo/osm/ikebukuro-shiki.osm.json',
    graphModule: 'src/data/tojo/sections/ikebukuro-shiki.graph.ts',
    graphExport: 'ikebukuroShikiTopology',
    geo: 'src/data/tojo/sections/ikebukuro-shiki.geo.json',
    speeds: 'src/data/tojo/sections/ikebukuro-shiki.speeds.json',
    speedDoc: 'docs/speed-estimate.md',
  },
  // 2026-12-12 に作った最初の区間。上板橋の参照画像との重ね合わせ（npm run snapshot・?diag）用に残している
  'tokiwadai-kamiitabashi': {
    name: 'ときわ台〜上板橋',
    bbox: [35.755, 139.666, 35.767, 139.695],
    select: {
      ways: {
        1564824625: 'down-main', // 下り本線
        198591363: 'up-main', // 上り本線
        185561285: 'down-loop', // 下副線（上板橋の下り待避線）
        222161788: 'up-loop', // 上副線（上板橋の上り待避線）
        185561288: 'crossover-west', // 渡り線 下り本線→上副線（池袋方）
        185561289: 'up-loop-east', // 上副線→上り本線（川越方）
        185561286: 'siding', // 引上線
        185561287: 'crossover-east', // 渡り線 下り本線→引上線（川越方）
        185301205: 'platform-tokiwadai',
        185561617: 'platform-kamiitabashi-12', // 下副線・下り本線の間のホーム（番号は仮）
        185561616: 'platform-kamiitabashi-34', // 上副線・上り本線の間のホーム（番号は仮）
      },
    },
    osm: 'src/data/tojo/osm/tokiwadai-kamiitabashi.osm.json',
    graphModule: 'src/data/tojo/sections/tokiwadai-kamiitabashi.graph.ts',
    graphExport: 'tokiwadaiKamiitabashiTopology',
    geo: 'src/data/tojo/sections/tokiwadai-kamiitabashi.geo.json',
  },
};

export function sectionFromArgs(argv = process.argv.slice(2)) {
  const id = argv.find((a) => !a.startsWith('-')) ?? DEFAULT_SECTION;
  const section = SECTIONS[id];
  if (!section) throw new Error(`区間 ${id} が無い（${Object.keys(SECTIONS).join(', ')}）`);
  return { id, ...section };
}
