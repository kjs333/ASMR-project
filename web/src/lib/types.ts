// 데이터의 모양. docs/db.md 의 3절(목록)과 6절(브라우저에 저장하는 풍경)을 따른다.

export type Point = { x: number; y: number };

// 치는 도구가 따로 있는 오브젝트의 움직임. 자리와 크기는 몸통 그림의 폭과 높이에 대한 비율이다.
export type StrikeMotion = {
  type: 'strike';
  tool_path: string;
  tool_box: { x: number; y: number; width: number }; // 도구 그림의 왼쪽 위 자리와 폭
  pivot: Point; // 도구가 도는 축. 도구 그림의 폭과 높이에 대한 비율
  rest_angle: number; // 가만히 있을 때의 각도(도)
  hit_angle: number; // 몸통에 닿을 때의 각도(도)
  flip: boolean; // 참이면 도구 그림을 좌우로 뒤집어 놓는다
  windup_angle?: number; // 치기 전에 뒤로 당기는 각도. 없으면 당기지 않는다
  windup_seconds?: number; // 뒤로 당기는 데 걸리는 시간
  swing_seconds?: number; // 휘둘러 닿을 때까지의 시간
  recover_seconds?: number; // 치고 나서 제자리로 돌아오는 시간
  ring?: boolean; // 참이면 치고 나서 흔들리며 잦아든다
  body_pivot?: Point; // 몸통이 흔들릴 때의 축
  body_wobble?: number; // 몸통이 흔들리는 폭(도)
};

export type Asset = {
  id: string;
  kind: 'background' | 'object';
  name: string;
  source_title: string;
  source_url: string | null;
  image_paths: string[];
  sound_path: string;
  base_height: number | null;
  default_interval: number | null;
  jitter: boolean;
  frame_seconds: number;
  continuous: boolean; // 참이면 쉬는 시간 없이 계속 이어지는 오브젝트. 빠르기는 쓰지 않는다
  motion: StrikeMotion | null;
  sort_order: number;
  is_published: boolean;
};

export type SceneBackground =
  | { type: 'image'; assetId: string; volume: number }
  | { type: 'color'; color: string | null };

export type SceneObject = {
  key: string;
  assetId: string;
  x: number;
  y: number;
  scale: number;
  volume: number;
  interval: number;
  pan: boolean;
  depth: boolean;
  flip: boolean; // 참이면 그림을 좌우로 뒤집어 보여 준다. 소리는 그대로다
};

export type Scene = {
  version: 1;
  masterVolume: number;
  background: SceneBackground;
  objects: SceneObject[];
};

export type Selection = { type: 'background' } | { type: 'object'; key: string } | null;

export const LIMITS = {
  maxObjects: 8,
  scaleMin: 0.4,
  scaleMax: 2.5,
  intervalMin: 0.5,
  intervalMax: 30,
} as const;
