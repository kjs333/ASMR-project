'use client';

import { formatSeconds, intervalToSlider, sliderToInterval } from '@/lib/scene';
import type { Asset, Scene, SceneBackground, SceneObject, Selection } from '@/lib/types';
import { Slider, Switch } from './controls';

type Props = {
  scene: Scene;
  assets: Map<string, Asset>;
  selected: Selection;
  onChangeBackground: (bg: SceneBackground) => void;
  onChangeObject: (key: string, patch: Partial<SceneObject>) => void;
  onRemoveObject: (key: string) => void;
};

// 색 배경의 견본. 그림에서 뽑은 색이라 오브젝트와 어울린다.
const SWATCHES: [string, string][] = [
  ['밤하늘', '#353B4C'],
  ['낮 하늘', '#ACB6C2'],
  ['비구름', '#BFBCBE'],
  ['먼 산', '#858C8C'],
  ['풀밭', '#A69F71'],
  ['잎', '#AEA759'],
  ['바위', '#B8906C'],
  ['아이보리 종이', '#EDE0CD'],
];

// 풍경 영역에서 고른 그림의 조절 항목.
export default function DetailPanel({ scene, assets, selected, onChangeBackground, onChangeObject, onRemoveObject }: Props) {
  const object = selected?.type === 'object' ? scene.objects.find((o) => o.key === selected.key) : undefined;
  const objectAsset = object ? assets.get(object.assetId) : undefined;

  if (object && objectAsset) {
    return (
      <div className="panel-body">
        <h3 className="detail-name">{objectAsset.name}</h3>
        <p className="sub detail-source">{objectAsset.source_title}</p>
        <Slider label="음량" value={object.volume} onChange={(volume) => onChangeObject(object.key, { volume })} />
        {/* 계속 이어지는 오브젝트는 쉬는 시간이 없으므로 빠르기를 보여 주지 않는다. */}
        {!objectAsset.continuous && (
          <Slider
            label="빠르기"
            value={intervalToSlider(object.interval)}
            valueText={`${formatSeconds(object.interval)}초 쉬고 울려요`}
            ends={['느리게', '빠르게']}
            onChange={(v) => onChangeObject(object.key, { interval: Math.round(sliderToInterval(v) * 10) / 10 })}
          />
        )}
        <Switch
          label="위치와 소리의 연결"
          description="놓인 자리에 따라 좌우 귀에 다르게 들려요"
          checked={object.pan}
          onChange={(pan) => onChangeObject(object.key, { pan })}
        />
        <Switch
          label="원근감"
          description="작게 줄일수록 멀리서 들려요"
          checked={object.depth}
          onChange={(depth) => onChangeObject(object.key, { depth })}
        />
        <Switch
          label="좌우 반전"
          description="그림을 좌우로 뒤집어요. 소리는 그대로예요"
          checked={object.flip}
          onChange={(flip) => onChangeObject(object.key, { flip })}
        />
        <button type="button" className="btn btn-danger detail-remove" onClick={() => onRemoveObject(object.key)}>
          삭제
        </button>
      </div>
    );
  }

  if (selected?.type === 'background') {
    const bg = scene.background;
    const asset = bg.type === 'image' ? assets.get(bg.assetId) : undefined;
    if (bg.type === 'image' && asset) {
      return (
        <div className="panel-body">
          <h3 className="detail-name">{asset.name}</h3>
          <p className="sub detail-source">배경</p>
          <Slider label="음량" value={bg.volume} onChange={(volume) => onChangeBackground({ ...bg, volume })} />
        </div>
      );
    }
    const color = bg.type === 'color' ? bg.color : null;
    return (
      <div className="panel-body">
        <h3 className="detail-name">색 배경</h3>
        <p className="sub detail-source">소리가 없는 배경이에요</p>
        <div className="field-label">색</div>
        <div className="swatches">
          {SWATCHES.map(([name, value]) => (
            <button
              key={value}
              type="button"
              className="swatch"
              style={{ background: value }}
              aria-label={name}
              title={name}
              aria-pressed={color?.toUpperCase() === value}
              onClick={() => onChangeBackground({ type: 'color', color: value })}
            />
          ))}
        </div>
        <div className="swatch-extra">
          <button type="button" className="btn" aria-pressed={color === null} onClick={() => onChangeBackground({ type: 'color', color: null })}>
            투명
          </button>
          <label className="btn color-pick">
            직접 고르기
            <input
              type="color"
              value={color ?? '#353b4c'}
              onChange={(e) => onChangeBackground({ type: 'color', color: e.target.value.toUpperCase() })}
            />
          </label>
        </div>
      </div>
    );
  }

  return (
    <div className="panel-body panel-empty">
      <p className="sub">풍경에서 그림을 눌러 선택하세요</p>
    </div>
  );
}
