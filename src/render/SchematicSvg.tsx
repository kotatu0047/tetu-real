import type { Pt } from '../graph/build';
import type { TrackEdge, TrackGraph } from '../types/graph';
import type { LodLevel, SectionSchematic, StationSummary } from '../types/schematic';
import type { Direction } from '../types/timetable';
import type { RouteGeometry } from '../graph/routeGeometry';
import type { TrainSpec } from '../types/train';
import { filterEdgesForRender } from './lod';

/** 描画中の 1 列車 */
export interface TrainView {
  id: string;
  spec: TrainSpec;
  direction: Direction;
  geometry: RouteGeometry;
  /** 進路始端からの先頭距離 [m]（範囲外の部分は描かない） */
  headM: number;
  highlighted?: boolean;
}

interface Props {
  graph: TrackGraph;
  schematic: SectionSchematic;
  lod: LodLevel;
  trains?: TrainView[];
  /** 強調表示する進路（選択中の列車） */
  highlightRoute?: { geometry: RouteGeometry; color: string } | null;
  /** 駅名・番線・方面などの文字を描くか（参照画像との比較時は false） */
  labels?: boolean;
  /** 白背景を敷くか */
  background?: boolean;
}

/** 参照画像（線幅 3px × 3 倍）に合わせた線の太さ */
const TRACK_W = 9;
const CAR_W = 22;
const CAR_GAP_M = 1.2;
const INK = '#111';

const toPath = (pts: Pt[]) =>
  pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

function TrackLayer({ edges, graph, lod }: { edges: TrackEdge[]; graph: TrackGraph; lod: LodLevel }) {
  // 行き止まり（次数 1 のノード）に車止めを描く
  const degree = new Map<string, number>();
  for (const e of Object.values(graph.edges)) {
    degree.set(e.from, (degree.get(e.from) ?? 0) + 1);
    degree.set(e.to, (degree.get(e.to) ?? 0) + 1);
  }
  // 区間の外へ続く線（tags に continues）には車止めを描かない
  const buffers = lod >= 2 ? edges.filter((e) => e.role === 'siding' && !e.tags?.includes('continues')) : [];
  return (
    <g className="layer-tracks" fill="none" stroke={INK} strokeWidth={TRACK_W} strokeLinejoin="round">
      {/* 1 つの path にまとめると接続部でアンチエイリアスが二重にならない */}
      <path d={edges.map((e) => toPath(e.polyline)).join(' ')} strokeLinecap="square" />
      {/* 選択・デバッグ用に edge ごとの透明なヒット領域を残す */}
      {edges.map((edge) => (
        <path key={edge.id} d={toPath(edge.polyline)} stroke="transparent" data-edge={edge.id}>
          <title>{edge.id}</title>
        </path>
      ))}
      {buffers.flatMap((edge) =>
        [
          { node: edge.to, end: edge.polyline.at(-1)!, prev: edge.polyline.at(-2)! },
          { node: edge.from, end: edge.polyline[0], prev: edge.polyline[1] },
        ]
          .filter((b) => degree.get(b.node) === 1)
          .map((b) => {
            const ang = Math.atan2(b.end.y - b.prev.y, b.end.x - b.prev.x);
            const nx = -Math.sin(ang) * 30;
            const ny = Math.cos(ang) * 30;
            return (
              <line
                key={`buf-${edge.id}-${b.node}`}
                x1={b.end.x - nx}
                y1={b.end.y - ny}
                x2={b.end.x + nx}
                y2={b.end.y + ny}
                strokeWidth={TRACK_W * 0.6}
              />
            );
          }),
      )}
    </g>
  );
}

function PlatformLayer({ stations }: { stations: StationSummary[] }) {
  return (
    <g className="layer-platforms" fill="#fff" stroke={INK} strokeWidth={TRACK_W}>
      {stations.flatMap((st) =>
        st.platforms.map((p, i) => (
          <rect key={`${st.id}-${i}`} x={p.x} y={p.y} width={p.w} height={p.h} />
        )),
      )}
    </g>
  );
}

function LabelLayer({ stations, lod }: { stations: StationSummary[]; lod: LodLevel }) {
  return (
    <g className="layer-labels" fill="#222" textAnchor="middle">
      {stations.map((st) => (
        <g key={st.id}>
          <text x={st.labelAt.x} y={st.labelAt.y} fontSize={34} fontWeight={700}>
            {st.name}
          </text>
          {lod >= 2 &&
            st.trackLabels?.map((t) => (
              <text
                key={t.num}
                x={t.x}
                y={t.y}
                fontSize={20}
                fontWeight={600}
                fill="#555"
                textAnchor="end"
              >
                {t.num}
              </text>
            ))}
        </g>
      ))}
    </g>
  );
}

function OverviewLayer({ schematic }: { schematic: SectionSchematic }) {
  const { down, up } = schematic.corridors;
  return (
    <g className="layer-overview">
      {[down, up].map((c, i) => (
        <line
          key={i}
          x1={c.x1}
          y1={c.y}
          x2={c.x2}
          y2={c.y}
          stroke={INK}
          strokeWidth={14}
          strokeLinecap="round"
        />
      ))}
      {schematic.stations.map((st) => (
        <g key={st.id}>
          <rect
            x={st.bbox.x}
            y={st.bbox.y}
            width={st.bbox.w}
            height={st.bbox.h}
            rx={18}
            fill="#e6e6e6"
            stroke="#555"
            strokeWidth={6}
          />
          <text
            x={st.bbox.x + st.bbox.w / 2}
            y={st.bbox.y + st.bbox.h / 2 + 22}
            fontSize={64}
            fontWeight={700}
            fill="#222"
            textAnchor="middle"
          >
            {st.name}
          </text>
        </g>
      ))}
    </g>
  );
}

/** 先頭の向きを示す三角 */
function HeadMarker({ x, y, angle, color }: { x: number; y: number; angle: number; color: string }) {
  const deg = (angle * 180) / Math.PI;
  return (
    <g transform={`translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(${deg.toFixed(1)})`}>
      <path d={`M 2 ${-CAR_W / 2} L ${CAR_W * 0.8} 0 L 2 ${CAR_W / 2} Z`} fill={color} stroke={INK} strokeWidth={2} />
    </g>
  );
}

function TrainLayer({ trains, lod, schematic }: { trains: TrainView[]; lod: LodLevel; schematic: SectionSchematic }) {
  return (
    <g className="layer-trains">
      {trains.map((tr) => {
        const color = tr.spec.color ?? '#2f6fde';
        const lenM = tr.spec.cars * tr.spec.carLengthM;
        const geo = tr.geometry;

        if (lod === 0) {
          // 概略: 編成の範囲を進行方向側のコリドー上に帯で描く
          const c = tr.direction === 'down' ? schematic.corridors.down : schematic.corridors.up;
          const pts = geo.path(tr.headM - lenM, tr.headM);
          if (pts.length < 2) return null;
          const xs = pts.map((p) => p.x);
          const x1 = Math.max(Math.min(...xs), c.x1);
          const x2 = Math.min(Math.max(...xs), c.x2);
          return (
            <rect
              key={tr.id}
              x={x1}
              y={c.y - 22}
              width={Math.max(x2 - x1, 24)}
              height={44}
              rx={10}
              fill={color}
              stroke={INK}
              strokeWidth={4}
            />
          );
        }

        const cars: Pt[][] = [];
        for (let i = 0; i < tr.spec.cars; i++) {
          const front = tr.headM - i * tr.spec.carLengthM;
          const rear = front - tr.spec.carLengthM + CAR_GAP_M;
          const pts = geo.path(rear, front);
          if (pts.length >= 2) cars.push(pts);
        }
        const headVisible = tr.headM >= 0 && tr.headM <= geo.totalM;
        const head = headVisible ? geo.pointAt(tr.headM) : null;
        return (
          <g key={tr.id} opacity={tr.highlighted === false ? 0.85 : 1}>
            {cars.map((pts, i) => (
              <g key={i}>
                <path d={toPath(pts)} fill="none" stroke={INK} strokeWidth={CAR_W + 4} strokeLinejoin="round" />
                <path d={toPath(pts)} fill="none" stroke={color} strokeWidth={CAR_W} strokeLinejoin="round" />
              </g>
            ))}
            {head && <HeadMarker x={head.x} y={head.y} angle={head.angle} color="#ffd43b" />}
          </g>
        );
      })}
    </g>
  );
}

export function SchematicSvg({
  graph,
  schematic,
  lod,
  trains = [],
  highlightRoute,
  labels = true,
  background = true,
}: Props) {
  const { width, height } = schematic.world;
  const edges = filterEdgesForRender(graph, lod);

  return (
    <g>
      {background && <rect x={0} y={0} width={width} height={height} fill="#ffffff" />}

      {lod === 0 ? (
        <OverviewLayer schematic={schematic} />
      ) : (
        <>
          {highlightRoute && (
            <path
              d={toPath(highlightRoute.geometry.fullPath())}
              fill="none"
              stroke={highlightRoute.color}
              strokeOpacity={0.28}
              strokeWidth={TRACK_W * 4}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}
          <PlatformLayer stations={schematic.stations} />
          <TrackLayer edges={edges} graph={graph} lod={lod} />
          {labels && <LabelLayer stations={schematic.stations} lod={lod} />}
        </>
      )}

      {labels && (
        <g fontSize={lod === 0 ? 48 : 24} fill="#666">
          <text x={24} y={height - 16}>
            ← {schematic.directionLabels.left}
          </text>
          <text x={width - 24} y={height - 16} textAnchor="end">
            {schematic.directionLabels.right} →
          </text>
        </g>
      )}

      <TrainLayer trains={trains} lod={lod} schematic={schematic} />
    </g>
  );
}
