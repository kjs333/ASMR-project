import { LIMITS, type Asset, type Scene, type SceneBackground, type SceneObject } from './types';

const STORAGE_KEY = 'asmr-scene';

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function emptyScene(): Scene {
  return { version: 1, masterVolume: 0.8, background: { type: 'color', color: null }, objects: [] };
}

const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;

function readBackground(v: unknown): SceneBackground {
  if (v && typeof v === 'object') {
    const b = v as Record<string, unknown>;
    if (b.type === 'image' && typeof b.assetId === 'string') {
      return { type: 'image', assetId: b.assetId, volume: num(b.volume, 0, 1, 0.7) };
    }
    if (b.type === 'color') {
      const color = typeof b.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : null;
      return { type: 'color', color };
    }
  }
  return { type: 'color', color: null };
}

function readObject(v: unknown): SceneObject | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.key !== 'string' || typeof o.assetId !== 'string') return null;
  return {
    key: o.key,
    assetId: o.assetId,
    x: num(o.x, 0, 1, 0.5),
    y: num(o.y, 0, 1, 0.5),
    scale: num(o.scale, LIMITS.scaleMin, LIMITS.scaleMax, 1),
    volume: num(o.volume, 0, 1, 0.8),
    interval: num(o.interval, LIMITS.intervalMin, LIMITS.intervalMax, 5),
    pan: o.pan === true,
    depth: o.depth === true,
    flip: o.flip === true, // 이 칸이 없던 때에 저장한 풍경은 뒤집지 않은 것으로 읽는다
  };
}

// 읽을 수 없는 모양이거나 모르는 판이면 저장한 풍경이 없는 것으로 본다. 범위를 벗어난 값은 범위 안으로 맞춘다.
export function parseScene(text: string | null): Scene | null {
  if (!text) return null;
  try {
    const raw = JSON.parse(text) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || raw.version !== 1) return null;
    const objects = Array.isArray(raw.objects)
      ? raw.objects.map(readObject).filter((o): o is SceneObject => o !== null).slice(0, LIMITS.maxObjects)
      : [];
    return {
      version: 1,
      masterVolume: num(raw.masterVolume, 0, 1, 0.8),
      background: readBackground(raw.background),
      objects,
    };
  } catch {
    return null;
  }
}

export function loadScene(): Scene | null {
  try {
    return parseScene(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveScene(scene: Scene): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(scene));
  } catch {
    // 저장소를 쓸 수 없는 브라우저(사생활 보호 모드 등)에서는 저장하지 못한다.
  }
}

export function newObjectKey(): string {
  return 'o-' + Math.random().toString(36).slice(2, 8);
}

export function newObject(asset: Asset, index: number): SceneObject {
  // 새로 올릴 때마다 조금씩 다른 자리에 놓아 겹쳐 보이지 않게 한다.
  const spots = [
    [0.5, 0.5], [0.32, 0.42], [0.68, 0.42], [0.4, 0.68], [0.62, 0.68], [0.22, 0.6], [0.8, 0.6], [0.5, 0.3],
  ];
  const [x, y] = spots[index % spots.length];
  return {
    key: newObjectKey(),
    assetId: asset.id,
    x,
    y,
    scale: 1,
    volume: 0.8,
    interval: clamp(asset.default_interval ?? 5, LIMITS.intervalMin, LIMITS.intervalMax),
    pan: false,
    depth: false,
    flip: false,
  };
}

// 빠르기 막대의 값(0 느림 ~ 1 빠름)과 쉬는 시간(초)을 서로 바꾼다. 짧은 간격 쪽을 더 촘촘하게 나눈다.
const RATIO = LIMITS.intervalMin / LIMITS.intervalMax;
export const sliderToInterval = (v: number) => LIMITS.intervalMax * Math.pow(RATIO, clamp(v, 0, 1));
export const intervalToSlider = (sec: number) =>
  clamp(Math.log(clamp(sec, LIMITS.intervalMin, LIMITS.intervalMax) / LIMITS.intervalMax) / Math.log(RATIO), 0, 1);

export function formatSeconds(sec: number): string {
  return sec < 10 ? sec.toFixed(1).replace(/\.0$/, '') : String(Math.round(sec));
}
