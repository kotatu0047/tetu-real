import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type { LocalProjection } from '../graph/geo';
import type { RouteGeometry } from '../graph/routeGeometry';
import type { EdgeRole, LatLon, TrackGraph } from '../types/graph';
import './GeoMapView.css';
import type { TrainView } from './SchematicSvg';

interface Props {
  graph: TrackGraph;
  /** 列車・進路の平面座標 → 緯度経度 */
  proj: LocalProjection;
  platforms: LatLon[][];
  stations: { name: string; at: LatLon }[];
  /** 線路データの出典 */
  attribution: string;
  /** geometry は地図の平面座標（geoRouteGeometry）のもの */
  trains: TrainView[];
  highlightRoute?: { geometry: RouteGeometry; color: string } | null;
  onSelectTrain?: (id: string) => void;
}

const GSI_PALE = 'https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png';
const GSI_ATTR =
  '<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noreferrer">地理院タイル</a>';

const TRACK_COLOR: Record<EdgeRole, string> = {
  main: '#222',
  platform: '#222',
  pass: '#222',
  connector: '#444',
  crossover: '#555',
  siding: '#777',
};

/** 車体の幅 [m]（地図の縮尺に合わせて線の太さにする） */
const CAR_WIDTH_M = 2.9;
const CAR_GAP_M = 1.2;

/** ズーム z の 1px あたりの長さ [m]（Web メルカトル） */
const metersPerPixel = (lat: number, zoom: number) =>
  (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / 2 ** (zoom + 8);

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface TrainLayers {
  cars: L.Polyline[];
  head: L.CircleMarker;
}

/**
 * 地理院タイル（淡色地図）の上に、OSM の線形で線路・ホーム・列車を描く。
 * 線路の間隔は 4〜5 m しかないので、縮小時は車両が線路をまたいで重なる（拡大すると分かれる）。
 */
export function GeoMapView({
  graph,
  proj,
  platforms,
  stations,
  attribution,
  trains,
  highlightRoute,
  onSelectTrain,
}: Props) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const trainGroupRef = useRef<L.LayerGroup | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);
  const trainLayersRef = useRef(new Map<string, TrainLayers>());
  const onSelectRef = useRef(onSelectTrain);
  const [zoom, setZoom] = useState(16);

  useEffect(() => {
    onSelectRef.current = onSelectTrain;
  }, [onSelectTrain]);

  // 地図と動かない層（線路・ホーム・駅名）
  useEffect(() => {
    const el = elRef.current;
    if (!el) return;
    const map = L.map(el, { preferCanvas: true, zoomSnap: 0.25, maxZoom: 20, zoomControl: false });
    // 左上は区間名と重なるので右下に置く
    L.control.zoom({ position: 'bottomright' }).addTo(map);
    // 地図の鉄道記号と重なるので背景は少し薄くする
    L.tileLayer(GSI_PALE, { attribution: GSI_ATTR, maxNativeZoom: 18, maxZoom: 20, opacity: 0.6 }).addTo(map);

    // 図形を足す前に表示範囲を決めておく（範囲が無いと投影できずに例外になる）
    const lines = Object.values(graph.edges).flatMap((e) => (e.geoLine ? [e] : []));
    map.fitBounds(L.latLngBounds(lines.flatMap((e) => e.geoLine!)), { padding: [24, 24] });
    const trackGroup = L.layerGroup().addTo(map);
    for (const p of platforms) {
      L.polygon(p, { color: '#8a8f98', weight: 1, fillColor: '#c9ccd2', fillOpacity: 0.9 }).addTo(
        trackGroup,
      );
    }
    for (const e of lines) {
      L.polyline(e.geoLine!, {
        color: TRACK_COLOR[e.role ?? 'main'],
        weight: 2,
        dashArray: e.role === 'siding' ? '6 4' : undefined,
        interactive: false,
      }).addTo(trackGroup);
    }
    for (const s of stations) {
      L.tooltip({ permanent: true, direction: 'top', className: 'geo-station-label', offset: [0, -14] })
        .setLatLng(s.at)
        .setContent(s.name)
        .addTo(map);
    }
    map.attributionControl.addAttribution(`線路・ホーム: ${attribution}`);

    // 中身が空の線は地図に載せない（canvas 描画で例外になる）。座標が入ってから載せる
    routeRef.current = L.polyline([], { weight: 10, opacity: 0.25, interactive: false });
    trainGroupRef.current = L.layerGroup().addTo(map);
    const trainLayers = trainLayersRef.current;

    setZoom(map.getZoom());
    map.on('zoomend', () => setZoom(map.getZoom()));
    // 親の大きさが変わったとき（表示の切り替えなど）に地図を合わせる
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    mapRef.current = map;

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      trainGroupRef.current = null;
      routeRef.current = null;
      trainLayers.clear();
    };
  }, [graph, platforms, stations, attribution]);

  // 選択中の列車の進路
  useEffect(() => {
    const route = routeRef.current;
    const map = mapRef.current;
    if (!route || !map) return;
    const pts = highlightRoute?.geometry.fullPath() ?? [];
    if (pts.length < 2) {
      route.remove();
      return;
    }
    route.setLatLngs(pts.map((p) => proj.toLatLon(p)));
    route.setStyle({ color: highlightRoute!.color });
    if (!map.hasLayer(route)) route.addTo(map).bringToBack();
  }, [highlightRoute, proj]);

  // 列車（毎フレーム。図形は作り直さず座標だけ更新する）
  useEffect(() => {
    const group = trainGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    const layers = trainLayersRef.current;
    const mpp = metersPerPixel(map.getCenter().lat, zoom);
    const carWeight = clamp(CAR_WIDTH_M / mpp, 3, 18);
    const seen = new Set<string>();

    for (const tr of trains) {
      seen.add(tr.id);
      let tl = layers.get(tr.id);
      if (!tl || tl.cars.length !== tr.spec.cars) {
        tl?.cars.forEach((c) => c.remove());
        tl?.head.remove();
        const select = () => onSelectRef.current?.(tr.id);
        tl = {
          cars: Array.from({ length: tr.spec.cars }, () =>
            L.polyline([], { lineCap: 'butt' }).on('click', select),
          ),
          head: L.circleMarker([0, 0], { fillColor: '#ffd43b', fillOpacity: 1, color: '#333' }).on(
            'click',
            select,
          ),
        };
        layers.set(tr.id, tl);
      }
      const geo = tr.geometry;
      const color = tr.spec.color ?? '#2f6fde';
      tl.cars.forEach((car, i) => {
        const front = tr.headM - i * tr.spec.carLengthM;
        const rear = front - tr.spec.carLengthM + CAR_GAP_M;
        const pts = geo.path(rear, front);
        // 区間外の車両は地図から外す（空の線は載せない）
        if (pts.length < 2) {
          group.removeLayer(car);
          return;
        }
        car.setLatLngs(pts.map((p) => proj.toLatLon(p)));
        if (!group.hasLayer(car)) group.addLayer(car);
        car.setStyle({
          color,
          weight: carWeight,
          opacity: tr.highlighted ? 1 : 0.85,
        });
      });
      const headVisible = tr.headM >= 0 && tr.headM <= geo.totalM;
      if (headVisible) {
        tl.head.setLatLng(proj.toLatLon(geo.pointAt(tr.headM)));
        tl.head.setRadius(clamp(carWeight * 0.45, 3, 7));
        tl.head.setStyle({ weight: tr.highlighted ? 2 : 1 });
        if (!group.hasLayer(tl.head)) group.addLayer(tl.head);
        else tl.head.bringToFront();
      } else {
        group.removeLayer(tl.head);
      }
    }
    for (const [id, tl] of layers) {
      if (seen.has(id)) continue;
      tl.cars.forEach((c) => c.remove());
      tl.head.remove();
      layers.delete(id);
    }
  }, [trains, zoom, proj]);

  return <div ref={elRef} className="geo-map" />;
}
