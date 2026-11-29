'use client';

import { fileUrl } from '@/lib/supabase';
import { LIMITS, type Asset, type Scene } from '@/lib/types';

type Props = {
  assets: Asset[];
  scene: Scene;
  onPickBackground: (asset: Asset) => void;
  onPickColor: () => void;
  onAddObject: (asset: Asset) => void;
};

// 배경과 오브젝트를 고르는 목록.
export default function SelectPanel({ assets, scene, onPickBackground, onPickColor, onAddObject }: Props) {
  const backgrounds = assets.filter((a) => a.kind === 'background');
  const objects = assets.filter((a) => a.kind === 'object');
  const bg = scene.background;
  const full = scene.objects.length >= LIMITS.maxObjects;

  return (
    <div className="panel-body">
      <h3 className="group-name">배경</h3>
      <div className="grid grid-bg">
        {backgrounds.map((a) => (
          <button
            key={a.id}
            type="button"
            className="cell"
            aria-pressed={bg.type === 'image' && bg.assetId === a.id}
            title={a.source_title}
            onClick={() => onPickBackground(a)}
          >
            <span className="thumb thumb-bg">
              {/* eslint-disable-next-line @next/next/no-img-element -- 저장소의 그림을 그대로 쓴다 */}
              <img src={fileUrl(a.image_paths[0])} alt="" loading="lazy" draggable={false} />
            </span>
            <span className="cell-name sub">{a.name}</span>
          </button>
        ))}
        <button type="button" className="cell" aria-pressed={bg.type === 'color'} onClick={onPickColor}>
          <span
            className={`thumb thumb-bg${bg.type === 'color' && bg.color ? '' : ' thumb-clear'}`}
            style={bg.type === 'color' && bg.color ? { background: bg.color } : undefined}
          />
          <span className="cell-name sub">색 배경</span>
        </button>
      </div>

      <h3 className="group-name">오브젝트</h3>
      {full && <p className="sub notice">오브젝트는 8개까지 올릴 수 있어요</p>}
      <div className={`grid grid-obj${full ? ' grid-full' : ''}`}>
        {objects.map((a) => (
          <button key={a.id} type="button" className="cell" disabled={full} title={a.source_title} onClick={() => onAddObject(a)}>
            <span className="thumb thumb-obj">
              {/* eslint-disable-next-line @next/next/no-img-element -- 저장소의 그림을 그대로 쓴다 */}
              <img src={fileUrl(a.image_paths[0])} alt="" loading="lazy" draggable={false} />
            </span>
            <span className="cell-name sub">{a.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
