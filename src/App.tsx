import { useCallback, useMemo, useState } from 'react';
import './App.css';
import {
  ikebukuroShikiGraph,
  ikebukuroShikiMap,
  ikebukuroShikiSchematic,
  tojoLineMeta,
  tojoServices,
  tojoSpeedLimits,
} from './data/tojo';
import { geoRouteGeometry, LocalProjection } from './graph/geo';
import { useSimulationClock } from './hooks/useSimulationClock';
import { GeoMapView } from './render/GeoMapView';
import { resolveLod } from './render/lod';
import { SchematicSvg, type TrainView } from './render/SchematicSvg';
import { SchematicViewport, type ViewportTransform } from './render/SchematicViewport';
import { msToKmh } from './sim/kinematics';
import { simulateRoute, type SimState } from './sim/simulateRoute';
import { trainLengthM } from './types/train';

const graph = ikebukuroShikiGraph;
const schematic = ikebukuroShikiSchematic;
const mapFeatures = ikebukuroShikiMap;
/** 地図上で列車を動かすための平面座標の原点 */
const proj = new LocalProjection(mapFeatures.stations[0].at);

type ViewMode = 'schematic' | 'map' | 'both';
const VIEW_LABEL: Record<ViewMode, string> = { schematic: '配線図', map: '地図', both: '両方' };
const initialView = (): ViewMode => {
  const v = new URLSearchParams(window.location.search).get('view');
  return v === 'map' || v === 'both' ? v : 'schematic';
};

/** 最後の列車が抜けてから少し余白を置く */
const TAIL_PAD_SEC = 3;

const fmtTime = (sec: number) => {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
};

type TrainStatus = 'waiting' | 'running' | 'dwelling' | 'gone' | 'arrived';

const STATUS_LABEL: Record<TrainStatus, string> = {
  waiting: '進入前',
  running: '走行',
  dwelling: '停車',
  gone: '区間外',
  arrived: '到着',
};

function App() {
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(4);
  const [selected, setSelected] = useState(0);
  const [viewport, setViewport] = useState<ViewportTransform>({ x: 0, y: 0, scale: 1 });
  const [showDetails, setShowDetails] = useState(false);
  const [view, setView] = useState<ViewMode>(initialView);

  const runs = useMemo(
    () =>
      tojoServices.map((svc) => ({
        svc,
        sim: simulateRoute(graph, svc.route, tojoSpeedLimits, {
          trainLengthM: trainLengthM(svc.train),
          entrySpeedKmh: svc.entrySpeedKmh,
          exitRunning: svc.exitRunning,
        }),
        /** 地図上の同じ進路（距離は配線図と共通） */
        geoGeometry: geoRouteGeometry(graph, svc.route, proj),
      })),
    [],
  );

  const totalSec = useMemo(
    () => Math.max(...runs.map((r) => r.svc.departSec + r.sim.durationSec)) + TAIL_PAD_SEC,
    [runs],
  );

  const onEnd = useCallback(() => setPlaying(false), []);
  const { elapsedSec, reset, seek } = useSimulationClock(totalSec, playing, speed, onEnd);

  const states = runs.map(({ svc, sim, geoGeometry }) => {
    const local = elapsedSec - svc.departSec;
    let status: TrainStatus;
    let state: SimState | null = null;
    if (local < 0) {
      // 停車状態から発車する列車は発車前もホームに見せる
      status = 'waiting';
      if (svc.entrySpeedKmh == null) state = sim.stateAt(0);
    } else if (local >= sim.durationSec) {
      status = svc.exitRunning ? 'gone' : 'arrived';
      if (!svc.exitRunning) state = sim.stateAt(sim.durationSec);
    } else {
      state = sim.stateAt(local);
      status = state.dwelling ? 'dwelling' : 'running';
    }
    return { svc, sim, geoGeometry, state, status };
  });

  /** 表示中の列車（geometry だけ配線図用・地図用で差し替える） */
  const trainViews = (geometryOf: (s: (typeof states)[number]) => TrainView['geometry']): TrainView[] =>
    states.flatMap((s, i) =>
      s.state
        ? [
            {
              id: s.svc.id,
              spec: s.svc.train,
              direction: s.svc.direction,
              geometry: geometryOf(s),
              headM: s.state.headM,
              highlighted: i === selected,
            },
          ]
        : [],
    );
  const trains = trainViews((s) => s.sim.geometry);
  const geoTrains = trainViews((s) => s.geoGeometry);

  const selectRun = runs[selected];
  const geoHighlight = useMemo(
    () => ({ geometry: selectRun.geoGeometry, color: selectRun.svc.train.color ?? '#2f6fde' }),
    [selectRun],
  );
  const onSelectTrain = useCallback(
    (id: string) => setSelected(runs.findIndex((r) => r.svc.id === id)),
    [runs],
  );

  const sel = states[selected];
  const selHead = sel.state ? sel.sim.geometry.headAt(sel.state.headM) : null;
  /** 選択中の列車の先頭（配線図の座標。区間外にいるときは端の点） */
  const selPoint = sel.state ? sel.sim.geometry.pointAt(sel.state.headM) : null;
  const lod = resolveLod(viewport.scale);

  return (
    <div className="app">
      <section className="diagram-stage" aria-label="配線図と地図">
        <div className="diagram-title">
          {tojoLineMeta.name} <span>池袋〜志木</span>
        </div>
        <div className="view-switch" role="group" aria-label="表示">
          {(Object.keys(VIEW_LABEL) as ViewMode[]).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
            >
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>
        <div className={`diagram-panes diagram-panes--${view}`}>
          {view !== 'map' && (
            <div className="diagram-pane">
              <SchematicViewport
                worldWidth={schematic.world.width}
                worldHeight={schematic.world.height}
                onTransformChange={setViewport}
                followX={selPoint?.x ?? null}
              >
                {(t) => (
                  <SchematicSvg
                    graph={graph}
                    schematic={schematic}
                    lod={resolveLod(t.scale)}
                    trains={trains}
                    highlightRoute={{ geometry: sel.sim.geometry, color: sel.svc.train.color ?? '#2f6fde' }}
                  />
                )}
              </SchematicViewport>
            </div>
          )}
          {view !== 'schematic' && (
            <div className="diagram-pane">
              <GeoMapView
                graph={graph}
                proj={proj}
                platforms={mapFeatures.platforms}
                stations={mapFeatures.stations}
                attribution={mapFeatures.attribution}
                trains={geoTrains}
                highlightRoute={geoHighlight}
                onSelectTrain={onSelectTrain}
              />
            </div>
          )}
        </div>
      </section>

      <footer className="control-dock">
        <div className="control-dock__primary">
          <div className="transport">
            <button
              type="button"
              className="btn-play"
              onClick={() => {
                if (!playing && elapsedSec >= totalSec) reset();
                setPlaying((p) => !p);
              }}
            >
              {playing ? '一時停止' : '再生'}
            </button>
            <button
              type="button"
              onClick={() => {
                reset();
                setPlaying(false);
              }}
            >
              先頭へ
            </button>
          </div>

          <label className="control-time">
            <span className="control-time__label">
              {fmtTime(elapsedSec)} / {fmtTime(totalSec)}
            </span>
            <input
              type="range"
              min={0}
              max={totalSec}
              step={0.1}
              value={elapsedSec}
              onChange={(e) => {
                seek(Number(e.target.value));
                setPlaying(false);
              }}
            />
          </label>

          <label className="control-field">
            <span>列車</span>
            <select value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
              {runs.map((r, i) => (
                <option key={r.svc.id} value={i}>
                  {r.svc.name}
                </option>
              ))}
            </select>
          </label>

          <label className="control-field control-field--speed">
            <span>再生速度 ×{speed}</span>
            <input
              type="range"
              min={1}
              max={20}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            />
          </label>

          <div className="control-meta">
            <span>
              {STATUS_LABEL[sel.status]}
              {sel.state && sel.status === 'running' && ` ${msToKmh(sel.state.speedMs).toFixed(0)} km/h`}
            </span>
            {selHead && (
              <>
                <span className="control-meta__sep">·</span>
                <code>{selHead.edgeId}</code>
              </>
            )}
            <span className="control-meta__sep">·</span>
            <span>LOD {lod}</span>
          </div>

          <button
            type="button"
            className="btn-details"
            onClick={() => setShowDetails((d) => !d)}
            aria-expanded={showDetails}
          >
            {showDetails ? '詳細を閉じる' : '詳細'}
          </button>
        </div>

        {showDetails && (
          <div className="control-dock__details">
            <table className="segments">
              <thead>
                <tr>
                  <th>列車</th>
                  <th>編成</th>
                  <th>状態</th>
                  <th>速度</th>
                </tr>
              </thead>
              <tbody>
                {states.map((s, i) => (
                  <tr key={s.svc.id} className={i === selected ? 'active' : undefined}>
                    <td>
                      <span className="swatch" style={{ background: s.svc.train.color }} />
                      {s.svc.name}
                    </td>
                    <td>{s.svc.train.name}</td>
                    <td>{STATUS_LABEL[s.status]}</td>
                    <td>
                      {s.state && s.status === 'running'
                        ? `${msToKmh(s.state.speedMs).toFixed(0)} km/h`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="segments">
              <thead>
                <tr>
                  <th>edge</th>
                  <th>長さ</th>
                  <th>制限</th>
                  <th>進入〜通過</th>
                </tr>
              </thead>
              <tbody>
                {sel.sim.segments.map((s) => (
                  <tr
                    key={s.edgeIndex}
                    className={selHead?.edgeId === s.edgeId ? 'active' : undefined}
                  >
                    <td>{s.edgeId}</td>
                    <td>{s.lengthM} m</td>
                    <td>{s.vmaxKmh} km/h</td>
                    <td>
                      {s.enterSec == null ? '—' : fmtTime(sel.svc.departSec + s.enterSec)}
                      {' – '}
                      {s.exitSec == null ? '—' : fmtTime(sel.svc.departSec + s.exitSec)}
                      {s.dwellSec > 0 && `（停車 ${s.dwellSec}s）`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </footer>
    </div>
  );
}

export default App;
