import { applyGeo, type SectionGeo } from '../../graph/geo';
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
export const tokiwadaiKamiitabashiGeoInfo = {
  attribution: tokiwadaiKamiitabashiGeo.attribution,
  source: tokiwadaiKamiitabashiGeo.source,
};
