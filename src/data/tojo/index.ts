import { applyGeo, type SectionGeo } from '../../graph/geo';
import type { LatLon } from '../../types/graph';
import tokiwadaiKamiitabashiOsm from './osm/tokiwadai-kamiitabashi.osm.json';
import tokiwadaiKamiitabashiGeo from './sections/tokiwadai-kamiitabashi.geo.json';
import { tokiwadaiKamiitabashiTopology } from './sections/tokiwadai-kamiitabashi.graph';

export { tojoLineMeta } from './line.meta';
export {
  KI_REF,
  tokiwadaiKamiitabashiSchematic,
  tokiwadaiKamiitabashiTopology,
} from './sections/tokiwadai-kamiitabashi.graph';
export { tojoSpeedLimits } from './speedLimits';
export { tojoServices, tojoTrains } from './sampleServices';

/** ときわ台〜上板橋（実長・地図上の線形つき）。geo.json の中身は applyGeo が確かめる */
export const tokiwadaiKamiitabashiGraph = applyGeo(
  tokiwadaiKamiitabashiTopology,
  tokiwadaiKamiitabashiGeo as unknown as SectionGeo,
);

const platformWays = tokiwadaiKamiitabashiOsm.ways.filter((w) => w.tags.railway === 'platform');
const centerOf = (rings: LatLon[][]): LatLon => {
  const pts = rings.flat();
  return [
    pts.reduce((a, p) => a + p[0], 0) / pts.length,
    pts.reduce((a, p) => a + p[1], 0) / pts.length,
  ];
};
const platformsOf = (prefix: string) =>
  platformWays.filter((w) => w.role.startsWith(prefix)).map((w) => w.coords as LatLon[]);

/** 地図に描くホーム（OSM の輪郭）と駅名の位置 */
export const tokiwadaiKamiitabashiMap = {
  platforms: platformWays.map((w) => w.coords as LatLon[]),
  stations: [
    { name: 'ときわ台', at: centerOf(platformsOf('platform-tokiwadai')) },
    { name: '上板橋', at: centerOf(platformsOf('platform-kamiitabashi')) },
  ],
  attribution: tokiwadaiKamiitabashiGeo.attribution,
};
