import { useState } from 'react';
import { KI_REF, tokiwadaiKamiitabashiGraph, tokiwadaiKamiitabashiSchematic } from '../data/tojo';
import { SchematicSvg } from './SchematicSvg';

// 参照画像は第三者の図のためリポジトリに含めない（.gitignore）。
// ローカルに sample-img/kamiitabashi.png がある場合だけ重ねる。
const refImages = import.meta.glob<string>('../../sample-img/kamiitabashi.png', {
  eager: true,
  query: '?url',
  import: 'default',
});
const refUrl: string | undefined = Object.values(refImages)[0];

/** 参照画像の世界座標上の配置（scripts/snapshot.mjs と同じ校正） */
const REF_RECT = {
  x: KI_REF.x,
  y: KI_REF.y,
  w: KI_REF.widthPx * KI_REF.scale,
  h: KI_REF.heightPx * KI_REF.scale,
};

/**
 * 配線図と参照画像（sample-img/kamiitabashi.png）を同じ座標系で重ねる診断ビュー。
 * URL に ?diag=kami-itabashi を付けると表示される。
 */
export function DiagOverlay() {
  const [opacity, setOpacity] = useState(0.45);
  const [showRef, setShowRef] = useState(true);

  return (
    <div style={{ width: '100%', height: '100vh', background: '#fff' }}>
      <div
        style={{
          position: 'fixed',
          top: 8,
          left: 8,
          zIndex: 10,
          background: 'rgba(255,255,255,0.9)',
          border: '1px solid #ccc',
          borderRadius: 6,
          padding: '6px 10px',
          fontSize: 12,
          display: 'flex',
          gap: 12,
          alignItems: 'center',
        }}
      >
        <strong>diag: 上板橋</strong>
        {!refUrl && <span>（sample-img/kamiitabashi.png が無いため参照画像なし）</span>}
        <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <input type="checkbox" checked={showRef} onChange={(e) => setShowRef(e.target.checked)} />
          参照
        </label>
        <label style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          透明度
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
          />
        </label>
      </div>

      <svg
        width="100%"
        height="100%"
        viewBox={`${REF_RECT.x} ${REF_RECT.y} ${REF_RECT.w} ${REF_RECT.h}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <SchematicSvg
          graph={tokiwadaiKamiitabashiGraph}
          schematic={tokiwadaiKamiitabashiSchematic}
          lod={2}
          labels={false}
        />
        {showRef && refUrl && (
          <image
            href={refUrl}
            x={REF_RECT.x}
            y={REF_RECT.y}
            width={REF_RECT.w}
            height={REF_RECT.h}
            opacity={opacity}
          />
        )}
      </svg>
    </div>
  );
}
