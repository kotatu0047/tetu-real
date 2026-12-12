import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import './SchematicViewport.css';

export interface ViewportTransform {
  x: number;
  y: number;
  scale: number;
}

interface Props {
  worldWidth: number;
  worldHeight: number;
  children: (transform: ViewportTransform) => ReactNode;
  onTransformChange?: (t: ViewportTransform) => void;
  /** 追従する点の x（世界座標。選択中の列車の先頭など）。指定すると「追従」ボタンが出る */
  followX?: number | null;
}

const MIN_SCALE = 0.08;
const MAX_SCALE = 6;
const ZOOM_FACTOR = 1.15;
const FIT_PAD = 16;
/** 追従するときの最小の拡大率（構内の配線が読める大きさ） */
const FOLLOW_MIN_SCALE = 0.6;

const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

/** 画面上の点 (px, py) を固定したまま拡大率を変える */
function zoomAround(prev: ViewportTransform, px: number, py: number, nextScale: number): ViewportTransform {
  const scale = clampScale(nextScale);
  const wx = (px - prev.x) / prev.scale;
  const wy = (py - prev.y) / prev.scale;
  return { scale, x: px - wx * scale, y: py - wy * scale };
}

export function SchematicViewport({ worldWidth, worldHeight, children, onTransformChange, followX }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState<ViewportTransform>({ x: 0, y: 0, scale: 1 });
  const [dragging, setDragging] = useState(false);
  /** ユーザーが操作したらリサイズ時の自動フィットを止める */
  const userMovedRef = useRef(false);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ dist: number } | null>(null);
  const canFollow = followX !== undefined;
  const [following, setFollowing] = useState(canFollow);
  const followingRef = useRef(following);
  useEffect(() => {
    followingRef.current = following;
  }, [following]);

  useEffect(() => {
    onTransformChange?.(transform);
  }, [transform, onTransformChange]);

  const computeFit = useCallback((): ViewportTransform | null => {
    const el = containerRef.current;
    if (!el) return null;
    const w = el.clientWidth - FIT_PAD * 2;
    const h = el.clientHeight - FIT_PAD * 2;
    if (w <= 0 || h <= 0) return null;
    const scale = clampScale(Math.min(w / worldWidth, h / worldHeight));
    return {
      scale,
      x: (el.clientWidth - worldWidth * scale) / 2,
      y: (el.clientHeight - worldHeight * scale) / 2,
    };
  }, [worldWidth, worldHeight]);

  const fit = useCallback(() => {
    userMovedRef.current = false;
    setFollowing(false);
    const t = computeFit();
    if (t) setTransform(t);
  }, [computeFit]);

  // 初回とリサイズ時にフィット（ResizeObserver は observe 直後にも 1 回呼ばれる）
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (userMovedRef.current || followingRef.current) return;
      const t = computeFit();
      if (t) setTransform(t);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [computeFit]);

  // 追従: 拡大率は保ったまま（小さすぎるときは広げて）、点 followX を画面の中央に置く
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !following || followX == null) return;
    setTransform((prev) => {
      const scale = Math.max(prev.scale, FOLLOW_MIN_SCALE);
      return { scale, x: el.clientWidth / 2 - followX * scale, y: el.clientHeight / 2 - (worldHeight / 2) * scale };
    });
  }, [following, followX, worldHeight]);

  // wheel は passive でない native リスナーで登録しないと preventDefault が効かない
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userMovedRef.current = true;
      const rect = el.getBoundingClientRect();
      // トラックパッドの細かい delta にも追従する連続ズーム
      const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
      setTransform((prev) =>
        zoomAround(prev, e.clientX - rect.left, e.clientY - rect.top, prev.scale * factor),
      );
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomCenter = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    userMovedRef.current = true;
    setTransform((prev) => zoomAround(prev, el.clientWidth / 2, el.clientHeight / 2, prev.scale * factor));
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()];
      pinchRef.current = { dist: Math.hypot(a.x - b.x, a.y - b.y) };
    }
    setDragging(true);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const pointers = pointersRef.current;
    const last = pointers.get(e.pointerId);
    if (!last) return;
    userMovedRef.current = true;
    const next = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, next);

    if (pointers.size >= 2 && pinchRef.current) {
      const [a, b] = [...pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const rect = e.currentTarget.getBoundingClientRect();
      const mx = (a.x + b.x) / 2 - rect.left;
      const my = (a.y + b.y) / 2 - rect.top;
      const ratio = pinchRef.current.dist > 0 ? dist / pinchRef.current.dist : 1;
      pinchRef.current = { dist };
      // 2 本指の場合は中点移動の半分ずつパン
      const dx = (next.x - last.x) / 2;
      const dy = (next.y - last.y) / 2;
      setTransform((prev) => {
        const z = zoomAround(prev, mx, my, prev.scale * ratio);
        return { ...z, x: z.x + dx, y: z.y + dy };
      });
      return;
    }

    const dx = next.x - last.x;
    const dy = next.y - last.y;
    if (Math.hypot(dx, dy) > 0) setFollowing(false);
    setTransform((prev) => ({ ...prev, x: prev.x + dx, y: prev.y + dy }));
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchRef.current = null;
    if (pointersRef.current.size === 0) setDragging(false);
  };

  return (
    <div className="schematic-viewport" ref={containerRef}>
      <div className="viewport-toolbar">
        <button type="button" onClick={() => zoomCenter(ZOOM_FACTOR)} aria-label="拡大">
          +
        </button>
        <button type="button" onClick={() => zoomCenter(1 / ZOOM_FACTOR)} aria-label="縮小">
          −
        </button>
        <button type="button" onClick={fit}>
          全体
        </button>
        {canFollow && (
          <button type="button" aria-pressed={following} onClick={() => setFollowing((f) => !f)}>
            追従
          </button>
        )}
      </div>
      <div
        className="viewport-surface"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ touchAction: 'none', cursor: dragging ? 'grabbing' : 'grab' }}
      >
        <svg width="100%" height="100%" className="viewport-svg">
          <g transform={`translate(${transform.x},${transform.y}) scale(${transform.scale})`}>
            {children(transform)}
          </g>
        </svg>
      </div>
    </div>
  );
}
