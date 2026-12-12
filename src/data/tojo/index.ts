import { applyGeo, type SectionGeo } from '../../graph/geo';
import { layoutLine } from '../../graph/lineLayout';
import type { LatLon } from '../../types/graph';
import ikebukuroShikiGeoJson from './sections/ikebukuro-shiki.geo.json';
import { ikebukuroShikiLine, ikebukuroShikiReference } from './sections/ikebukuro-shiki.graph';
import { buildTojoServices } from './sampleServices';
import tokiwadaiKamiitabashiGeo from './sections/tokiwadai-kamiitabashi.geo.json';
import { tokiwadaiKamiitabashiTopology } from './sections/tokiwadai-kamiitabashi.graph';

export { tojoLineMeta } from './line.meta';
export {
  KI_REF,
  tokiwadaiKamiitabashiSchematic,
  tokiwadaiKamiitabashiTopology,
} from './sections/tokiwadai-kamiitabashi.graph';
export { ikebukuroShikiTopology } from './sections/ikebukuro-shiki.graph';
export { tojoSpeedLimits } from './speedLimits';
export { tojoTrains } from './sampleServices';

const ikebukuroShikiGeo = ikebukuroShikiGeoJson as unknown as SectionGeo;

/**
 * 池袋〜志木（アプリで使う区間）。geo.json（OSM から生成）で実長・地図上の線形を付け、
 * 配線図の座標は OSM の距離から自動で決める（src/graph/lineLayout.ts）
 */
const ikebukuroShiki = layoutLine(ikebukuroShikiLine, applyGeo(ikebukuroShikiLine.graph, ikebukuroShikiGeo), {
  reference: ikebukuroShikiReference,
  directionLabels: { left: '池袋方面', right: '川越市方面' },
});
export const ikebukuroShikiGraph = ikebukuroShiki.graph;
export const ikebukuroShikiSchematic = ikebukuroShiki.schematic;

/** デモの列車（池袋〜志木） */
export const tojoServices = buildTojoServices(ikebukuroShikiGraph);

const centerOf = (pts: LatLon[]): LatLon => [
  pts.reduce((a, p) => a + p[0], 0) / pts.length,
  pts.reduce((a, p) => a + p[1], 0) / pts.length,
];

/** 地図に描くホーム（OSM の輪郭）と駅名の位置（駅のホームに沿う線路の中心） */
export const ikebukuroShikiMap = {
  platforms: ikebukuroShikiGeo.platforms ?? [],
  stations: ikebukuroShikiLine.stations.map((st) => ({
    name: st.name,
    at: centerOf(
      Object.values(ikebukuroShiki.graph.edges)
        .filter((e) => e.stationId === st.id && e.role === 'platform')
        .flatMap((e) => e.geoLine ?? []),
    ),
  })),
  attribution: ikebukuroShikiGeo.attribution,
};

/**
 * ときわ台〜上板橋（2026-12-12 に作った最初の区間）。上板橋の参照画像との重ね合わせ
 * （npm run snapshot・?diag=kami-itabashi）にだけ使う
 */
export const tokiwadaiKamiitabashiGraph = applyGeo(
  tokiwadaiKamiitabashiTopology,
  tokiwadaiKamiitabashiGeo as unknown as SectionGeo,
);
