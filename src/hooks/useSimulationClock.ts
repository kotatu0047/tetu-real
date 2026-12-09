import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * 再生中は requestAnimationFrame で経過秒を進める。
 * 終端に達したら onEnd を呼ぶ（呼び出し側で再生状態を戻す）。
 */
export function useSimulationClock(
  totalDurationSec: number,
  playing: boolean,
  speed: number,
  onEnd?: () => void,
) {
  const [elapsed, setElapsed] = useState(0);
  const elapsedRef = useRef(0);
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);

  const set = useCallback((v: number) => {
    elapsedRef.current = v;
    setElapsed(v);
  }, []);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let lastTs: number | null = null;
    const tick = (ts: number) => {
      if (lastTs != null) {
        // タブ復帰時などの大きな飛びは 250ms に制限
        const dt = (Math.min(ts - lastTs, 250) / 1000) * speed;
        const next = Math.min(elapsedRef.current + dt, totalDurationSec);
        set(next);
        if (next >= totalDurationSec) {
          onEndRef.current?.();
          return;
        }
      }
      lastTs = ts;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, totalDurationSec, set]);

  const seek = useCallback(
    (sec: number) => set(Math.min(Math.max(sec, 0), totalDurationSec)),
    [set, totalDurationSec],
  );
  const reset = useCallback(() => set(0), [set]);

  return { elapsedSec: Math.min(elapsed, totalDurationSec), reset, seek };
}
