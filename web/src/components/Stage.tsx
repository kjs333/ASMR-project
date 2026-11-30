'use client';

import { useEffect, useMemo, useRef } from 'react';
import { fileUrl } from '@/lib/supabase';
import { clamp } from '@/lib/scene';
import { LIMITS, type Asset, type Scene, type SceneObject, type Selection } from '@/lib/types';
import ObjectArt, { type Ticker } from './ObjectArt';
import { IconClose } from './icons';

type Props = {
  scene: Scene | null;
  assets: Map<string, Asset>;
  editing: boolean;
  selected: Selection;
  onSelect: (s: Selection) => void;
  onChangeObject: (key: string, patch: Partial<SceneObject>) => void;
  onRemoveObject: (key: string) => void;
  onTogglePlay: () => void;
};

// 손으로 찢은 한지 같은 가장자리. 네 변을 0~3px 안쪽으로 불규칙하게 들여 자른다.
// 자리는 비율로, 들이는 폭은 픽셀로 적어서 크기가 바뀌어도 모양이 흔들리지 않는다.
function tornEdge(): string {
  let seed = 20261129;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const inset = () => (0.4 + rand() * 2.8).toFixed(1) + 'px';
  const points: string[] = [];
  const LONG = 72, SHORT = 42;
  for (let i = 0; i < LONG; i++) points.push(`${((i + rand() * 0.6) / LONG) * 100}% ${inset()}`);
  for (let i = 0; i < SHORT; i++) points.push(`calc(100% - ${inset()}) ${((i + rand() * 0.6) / SHORT) * 100}%`);
  for (let i = LONG; i > 0; i--) points.push(`${((i - rand() * 0.6) / LONG) * 100}% calc(100% - ${inset()})`);
  for (let i = SHORT; i > 0; i--) points.push(`${inset()} ${((i - rand() * 0.6) / SHORT) * 100}%`);
  return `polygon(${points.join(', ')})`;
}
const TORN_EDGE = tornEdge();

type Drag =
  | { kind: 'move'; key: string; dx: number; dy: number }
  | { kind: 'resize'; key: string; cx: number; cy: number; startDist: number; startScale: number };

export default function Stage({ scene, assets, editing, selected, onSelect, onChangeObject, onRemoveObject, onTogglePlay }: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const ticker = useMemo<Ticker>(() => new Map(), []);

  // 그림의 움직임은 화면을 그릴 때마다 소리 엔진의 시계를 읽어 맞춘다. 소리 자체는 이 반복에 기대지 않는다.
  useEffect(() => {
    let id = 0;
    const loop = () => {
      ticker.forEach((tick) => tick());
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [ticker]);

  const bg = scene?.background;
  const bgAsset = bg && bg.type === 'image' ? assets.get(bg.assetId) : undefined;
  const bgImage = bgAsset && bgAsset.kind === 'background' ? bgAsset : null;
  const bgColor = bg && bg.type === 'color' ? bg.color : null;
  const transparent = !bgImage && !bgColor;

  // 목록에서 지워졌거나 숨겨진 것은 조용히 건너뛴다.
  const objects = (scene?.objects ?? []).flatMap((o) => {
    const asset = assets.get(o.assetId);
    return asset && asset.kind === 'object' ? [{ o, asset }] : [];
  });

  const toStage = (e: React.PointerEvent) => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, rect: r };
  };

  const startMove = (e: React.PointerEvent, o: SceneObject) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect({ type: 'object', key: o.key });
    const p = toStage(e);
    drag.current = { kind: 'move', key: o.key, dx: o.x - p.x, dy: o.y - p.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const startResize = (e: React.PointerEvent, o: SceneObject) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const r = stageRef.current!.getBoundingClientRect();
    const cx = r.left + o.x * r.width, cy = r.top + o.y * r.height;
    drag.current = { kind: 'resize', key: o.key, cx, cy, startDist: Math.max(8, Math.hypot(e.clientX - cx, e.clientY - cy)), startScale: o.scale };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (d.kind === 'move') {
      const p = toStage(e);
      onChangeObject(d.key, { x: clamp(p.x + d.dx, 0, 1), y: clamp(p.y + d.dy, 0, 1) });
    } else {
      const dist = Math.hypot(e.clientX - d.cx, e.clientY - d.cy);
      onChangeObject(d.key, { scale: clamp((d.startScale * dist) / d.startDist, LIMITS.scaleMin, LIMITS.scaleMax) });
    }
  };

  const endDrag = () => {
    drag.current = null;
  };

  const boxStyle = (o: SceneObject, asset: Asset): React.CSSProperties => ({
    left: `${o.x * 100}%`,
    top: `${o.y * 100}%`,
    height: `${(asset.base_height ?? 0.2) * o.scale * 100}cqh`,
  });

  const onStagePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (editing) onSelect({ type: 'background' });
    else if (scene) onTogglePlay();
  };

  return (
    <div
      ref={stageRef}
      className={`stage${editing ? ' stage-editing' : ''}${!scene ? ' stage-empty' : ''}${scene && !editing ? ' stage-playable' : ''}`}
      onPointerDown={onStagePointerDown}
    >
      <div className="paper-shadow">
      <div className={`paper${transparent && editing ? ' paper-outline' : ''}`} style={{ clipPath: TORN_EDGE }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 저장소의 그림을 그대로 쓴다 */}
        {bgImage && <img className="bg-img" src={fileUrl(bgImage.image_paths[0])} alt={bgImage.name} draggable={false} />}
        {!bgImage && bgColor && <div className="bg-color" style={{ background: bgColor }} />}
        {objects.map(({ o, asset }) => (
          <div key={o.key} className="obj" style={boxStyle(o, asset)}>
            <ObjectArt asset={asset} tickKey={o.key} ticker={ticker} voiceKey={o.key} flip={o.flip} />
          </div>
        ))}
      </div>
      </div>

      {editing && selected?.type === 'background' && <div className="bg-selected" />}

      {editing && (
        <div className="hits">
          {objects.map(({ o, asset }) => {
            const isSelected = selected?.type === 'object' && selected.key === o.key;
            return (
              <div
                key={o.key}
                className={`hit${isSelected ? ' hit-selected' : ''}`}
                style={boxStyle(o, asset)}
                onPointerDown={(e) => startMove(e, o)}
                onPointerMove={onMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                role="button"
                aria-label={`${asset.name} 선택`}
                aria-pressed={isSelected}
              >
                {/* 그림과 같은 크기의 누르는 자리를 만들려고 첫 그림을 보이지 않게 한 번 더 놓는다. */}
                {/* eslint-disable-next-line @next/next/no-img-element -- 저장소의 그림을 그대로 쓴다 */}
                <img className="hit-sizer" src={fileUrl(asset.image_paths[0])} alt="" draggable={false} />
                {isSelected && (
                  <>
                    <div className="sel-box" />
                    {(['tl', 'tr', 'bl', 'br'] as const).map((corner) => (
                      <div
                        key={corner}
                        className={`sel-handle sel-${corner}`}
                        onPointerDown={(e) => startResize(e, o)}
                        onPointerMove={onMove}
                        onPointerUp={endDrag}
                        onPointerCancel={endDrag}
                      />
                    ))}
                    <button
                      type="button"
                      className="sel-remove"
                      aria-label={`${asset.name} 삭제`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => onRemoveObject(o.key)}
                    >
                      <IconClose />
                    </button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      {!scene && (
        <div className="guide">
          <svg className="guide-box" aria-hidden="true">
            <rect x="1" y="1" width="100%" height="100%" />
          </svg>
          {/* 안내 문구는 오른쪽 위에 두고, 바로 위의 편집 버튼을 곧은 화살표로 가리킨다. */}
          <div className="guide-note">
            <svg className="guide-arrow" width="16" height="56" viewBox="0 0 16 56" aria-hidden="true">
              <path d="M8 55 L8 2 M1.5 10 L8 2 L14.5 10" />
            </svg>
            <p className="guide-text">편집 버튼을 눌러서 ASMR을 조합해보세요</p>
          </div>
        </div>
      )}
    </div>
  );
}
