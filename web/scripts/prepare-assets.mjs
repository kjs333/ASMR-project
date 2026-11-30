// 처음 넣는 11개의 그림과 소리를 올릴 수 있는 모양으로 바꾼다.
//
//   node scripts/prepare-assets.mjs            그림과 소리를 모두 만든다
//   node scripts/prepare-assets.mjs --images   그림만
//   node scripts/prepare-assets.mjs --sounds   소리만
//   node scripts/prepare-assets.mjs --analyze  소리 조각 후보만 표로 보여 준다(파일은 만들지 않는다)
//
// 원본은 건드리지 않는다. 결과는 프로젝트 루트의 data/upload/ 아래에 만들고,
// 올리기 스크립트가 읽을 목록(manifest.json)도 함께 쓴다. ffmpeg 가 필요하다.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const IMG = path.join(ROOT, 'data', 'img');
const SRC = path.join(ROOT, 'data', 'asmr', '원본');
const OUT = path.join(ROOT, 'data', 'upload');
const args = new Set(process.argv.slice(2));
const only = (flag) => args.size === 0 || args.has(flag);

/* ---------- 목록 ---------- */

const BACKGROUNDS = [
  { id: 'wondobong', name: '북한산 원도봉계곡의 여름', num: '15076158' },
  { id: 'wangdeungjae', name: '지리산 왕등재 습지의 여름', num: '15068193' },
  { id: 'baegundong', name: '가야산 백운동에 내려앉은 빗소리', num: '15104785' },
  { id: 'sangoljjagi', name: '지리산 산골짜기의 물소리', num: '15076211' },
];

// frames: 움직임 순서대로. 첫 장이 가만히 있을 때의 그림이다.
// align: 'bottom' 이면 그림마다 발(아래쪽)을 맞춰 겹치고, 'none' 이면 그대로 겹친다.
// sound: 소리 조각을 고르는 값. 아래 pickEvent 설명 참고.
const OBJECTS = [
  { id: 'cuckoo', name: '뻐꾸기', source: '속리산 뻐꾸기 소리', num: '15076187', frames: ['뻐꾸기_1', '뻐꾸기_2'], align: 'bottom',
    baseHeight: 0.17, interval: 5, jitter: true, frameSeconds: 0.22,
    sound: { hp: 300, k: 0.45, gap: 0.5, min: 0.5, max: 1.6, ideal: 1.0, quiet: 0.5, tail: 0.25 } },
  { id: 'thrush', name: '되지빠귀', source: '속리산 되지빠귀 소리', num: '15076180', frames: ['되지빠귀_1', '되지빠귀_2'], align: 'bottom',
    baseHeight: 0.15, interval: 5, jitter: true, frameSeconds: 0.18,
    sound: { hp: 500, k: 0.45, gap: 0.35, min: 0.8, max: 3.5, ideal: 2.0, quiet: 0.5, tail: 0.25 } },
  { id: 'warbler', name: '섬휘파람새', source: '한라산 섬휘파람새 소리', num: '15076182', frames: ['섬휘파람새_1', '섬휘파람새_2'], align: 'bottom',
    baseHeight: 0.12, interval: 5, jitter: true, frameSeconds: 0.18,
    // 자동으로 고르면 다른 새가 크게 지저귀는 구간이 잡힌다. 음역 그림에서 섬휘파람새가 혼자 우는 구간(26초)을 찾아 직접 지정했다.
    sound: { manual: { start: 26.3, length: 2.0, fadeOut: 0.3, filters: ['highpass=f=500'] } } },
  { id: 'frog', name: '북방산개구리', source: '속리산 북방산개구리 소리', num: '15076190', frames: ['북방산개구리_1', '북방산개구리_2'], align: 'bottom',
    baseHeight: 0.12, interval: 5, jitter: true, frameSeconds: 0.16,
    sound: { hp: 200, k: 0.45, gap: 0.3, min: 0.5, max: 3.5, ideal: 1.5, quiet: 0.4, tail: 0.2 } },
  // 풍탁: 2번 그림이 가운데(가만히 있을 때). 왼쪽 끝 → 왼쪽 → 가운데 → 오른쪽 → 가운데 → 왼쪽 순으로 흔들린다.
  { id: 'pungtak', name: '풍탁', source: '지리산 화엄사 풍탁 소리', num: '15076195',
    frames: ['풍탁_2', '풍탁_4', '풍탁_1', '풍탁_2', '풍탁_3', '풍탁_2', '풍탁_1'], align: 'none',
    baseHeight: 0.26, interval: 8, jitter: false, frameSeconds: 0.17,
    // 이 영상은 내내 물소리가 깔려 있고 400Hz 부근에 풍탁보다 큰 소리가 있어서 자동으로 고르면 엉뚱한 구간이 잡힌다.
    // 그래서 들어 보고 고른 구간(3분 46초)을 직접 지정하고, 풍탁의 음역(1,550~3,900Hz)만 남게 위아래를 걸러 낸다.
    sound: { manual: { start: 225.95, length: 3.3, fadeOut: 1.4, filters: ['highpass=f=1300', 'highpass=f=1300', 'lowpass=f=8000'] } } },
  { id: 'bell', name: '범종', source: '지리산 화엄사 범종 타종', num: '15068173', frames: ['범종'], tool: '당목',
    baseHeight: 0.36, interval: 20, jitter: false, frameSeconds: 0.15,
    // 0분 58초의 타종. 1분 8초부터 풍경 소리가 섞여서 9초만 쓴다. 100Hz 아래의 웅웅거림을 거르고,
    // 종소리가 낮은 음이라 다른 소리에 묻힌다. 파일을 눌러서 키우지 않고, 이 조각만 최대 크기 가까이 두고
    // 다른 소리를 6dB 낮춰 둔다(peak).
    sound: { manual: { start: 58.87, length: 9, fadeOut: 3, peak: -3, filters: ['highpass=f=100', 'highpass=f=100'] } } },
  { id: 'moktak', name: '목탁', source: '내장산 학바위 산사 목탁 소리', num: '15076130', frames: ['목탁'], tool: '목탁채', rotate: 90,
    // 오른쪽으로 90도 돌려 넣는다. 돌리면 높이가 길어지므로 기본 크기를 0.13에서 0.2로 바꿔 보이는 크기를 지킨다.
    baseHeight: 0.2, interval: 1, jitter: false, frameSeconds: 0.15,
    // 원본의 목탁 소리가 아주 작아서 14dB쯤 키워야 하는데, 그러면 넓게 깔린 잡음이 치직거린다.
    // 목탁 소리는 600Hz 부근에 있으므로 300~2,500Hz만 남기고 잡음 줄이기를 한다. 구간은 3분 26초의 한 번 치는 소리다.
    sound: { manual: { start: 206.655, length: 0.45, fadeOut: 0.12,
      filters: ['highpass=f=300', 'lowpass=f=2500', 'lowpass=f=2500', 'afftdn=nr=30:nf=-40:tn=1'] } } },
];

/* ---------- 그림 ---------- */

async function loadRgba(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

// 불투명한 부분을 둘러싼 네모 [왼쪽, 위, 오른쪽, 아래] (끝 포함)
function alphaBox({ data, width, height }) {
  let l = width, t = height, r = -1, b = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] > 16) {
        if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y;
      }
    }
  }
  return [l, t, r, b];
}

const objectPng = (name) => path.join(IMG, 'object', name + '.png');

async function writeWebp(pipeline, file, quality = 86) {
  await pipeline.webp({ quality, alphaQuality: 90, effort: 5 }).toFile(file);
  return fs.statSync(file).size;
}

// 여러 장을 같은 크기의 판에 맞춰 잘라 낸다. 그대로 겹쳐 놓으면 움직임이 이어진다.
async function buildFrames(def, dir) {
  const names = [...new Set(def.frames)];
  const loaded = new Map();
  for (const n of names) {
    const img = await loadRgba(objectPng(n));
    loaded.set(n, { img, box: alphaBox(img) });
  }
  const first = loaded.get(def.frames[0]);
  const shiftY = new Map(); // 발을 맞추려고 아래로 옮기는 양
  for (const [n, v] of loaded) shiftY.set(n, def.align === 'bottom' ? first.box[3] - v.box[3] : 0);
  let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity;
  for (const [n, v] of loaded) {
    const dy = shiftY.get(n);
    L = Math.min(L, v.box[0]); R = Math.max(R, v.box[2]);
    T = Math.min(T, v.box[1] + dy); B = Math.max(B, v.box[3] + dy);
  }
  const pad = 6;
  L -= pad; T -= pad; R += pad; B += pad;
  const W = R - L + 1, H = B - T + 1;
  const scale = 768 / Math.max(W, H);
  const files = new Map();
  for (const [n, v] of loaded) {
    const dy = shiftY.get(n);
    // 판(W x H)의 (x, y)는 원본 그림의 (x + L, y + T - dy)다. 원본 밖은 투명으로 둔다.
    const src = v.img, buf = Buffer.alloc(W * H * 4);
    for (let y = 0; y < H; y++) {
      const sy = y + T - dy;
      if (sy < 0 || sy >= src.height) continue;
      const x0 = Math.max(0, -L), x1 = Math.min(W, src.width - L);
      if (x1 <= x0) continue;
      src.data.copy(buf, (y * W + x0) * 4, (sy * src.width + x0 + L) * 4, (sy * src.width + x1 + L) * 4);
    }
    const idx = names.indexOf(n) + 1;
    const file = path.join(dir, `frame-${idx}.webp`);
    const size = await writeWebp(sharp(buf, { raw: { width: W, height: H, channels: 4 } }).resize(Math.round(W * scale), Math.round(H * scale)), file);
    files.set(n, { file: `frame-${idx}.webp`, size });
  }
  return { images: def.frames.map((n) => files.get(n).file), unique: [...files.values()], canvas: [W, H] };
}

// 치는 도구가 있는 오브젝트: 몸통과 도구를 따로 잘라 내고, 도구의 자리와 축을 몸통에 대한 비율로 계산한다.
// 숫자는 시험 페이지에서 그림을 보며 맞춘 값이다(원본 그림의 픽셀 좌표).
async function buildStrike(def, dir) {
  const bodyImg = await loadRgba(objectPng(def.frames[0]));
  const toolImg = await loadRgba(objectPng(def.tool));
  const bb = alphaBox(bodyImg), tb = alphaBox(toolImg);
  const bw = bb[2] - bb[0] + 1, bh = bb[3] - bb[1] + 1, tw = tb[2] - tb[0] + 1, th = tb[3] - tb[1] + 1;
  let motion;
  if (def.id === 'bell') {
    // 당목은 몸통의 0.9배 크기. 통나무 끝(979,1005)이 종의 왼쪽 아래(270,870)에서 조금(gap) 떨어져 있고, 사슬 맨 위(628,18)가 축이다.
    const s = 0.9, gap = 40 * (bh / 1000);
    const left = 270 - gap - 979 * s + tb[0] * s - bb[0];
    const top = 870 - 1005 * s + tb[1] * s - bb[1];
    const reach = Math.hypot(979 - 628, 1005 - 18) * s;
    motion = {
      type: 'strike',
      tool_box: { x: left / bw, y: top / bh, width: (tw * s) / bw },
      pivot: { x: (628 - tb[0]) / tw, y: (18 - tb[1]) / th },
      rest_angle: 0,
      hit_angle: -(Math.atan(gap / reach) * 180) / Math.PI,
      flip: false,
      windup_angle: 9, windup_seconds: 0.7, swing_seconds: 0.3, recover_seconds: 2.5, ring: true,
      body_pivot: { x: (624 - bb[0]) / bw, y: 0 }, body_wobble: 1.3,
    };
  } else if (def.id === 'moktak') {
    // 목탁채는 몸통의 0.7배 크기이고 좌우를 뒤집는다. 손잡이 끝이 축이고, 머리가 몸통 위(300,28)를 친다.
    const s = 0.7, L = 831 * s, A = (24 * Math.PI) / 180;
    const px = 300 - bb[0] + L * Math.cos(A), py = 28 - bb[1] - 62 * s - L * Math.sin(A); // 축의 자리(몸통 기준)
    // 뒤집은 뒤 잘라 낸 도구 그림에서 축은 오른쪽 끝, 원본의 세로 97 줄에 있다.
    const pivotX = (926 - 19 - (926 - 1 - tb[2])) / tw; // = 오른쪽 끝에서 원본 가장자리까지의 남는 폭을 뺀 자리
    const pivotY = (97 - tb[1]) / th;
    motion = {
      type: 'strike',
      tool_box: { x: (px - pivotX * tw * s) / bw, y: (py - pivotY * th * s) / bh, width: (tw * s) / bw },
      pivot: { x: pivotX, y: pivotY },
      rest_angle: -9, hit_angle: -24, flip: true,
      windup_angle: 0, windup_seconds: 0, swing_seconds: 0.08, recover_seconds: 0.12, ring: false,
    };
  }
  const round = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === 'number' ? Math.round(v * 10000) / 10000 : v)));
  // 오른쪽(시계 방향)으로 90도 돌려 넣는 오브젝트: 몸통과 도구 그림을 함께 돌리고, 도구의 자리와 축도 돌린 모양에 맞게 옮긴다.
  // 몸통의 (x, y)는 돌린 뒤 (높이 - y, x)가 된다. 각도는 전체가 함께 돌므로 그대로다.
  const turned = def.rotate === 90;
  if (turned) {
    const X = motion.tool_box.x * bw, Y = motion.tool_box.y * bh, Wt = motion.tool_box.width * bw, Ht = (Wt * th) / tw;
    motion.tool_box = { x: (bh - (Y + Ht)) / bh, y: X / bw, width: Ht / bh };
    motion.pivot = { x: 1 - motion.pivot.y, y: motion.pivot.x };
    if (motion.body_pivot) motion.body_pivot = { x: 1 - motion.body_pivot.y, y: motion.body_pivot.x };
  }
  const cut = async (img, box, file, flip) => {
    const w = box[2] - box[0] + 1, h = box[3] - box[1] + 1, sc = 768 / Math.max(w, h);
    let p = sharp(img).extract({ left: box[0], top: box[1], width: w, height: h }).resize(Math.round(w * sc), Math.round(h * sc));
    if (flip) p = p.flop();
    // 돌리기는 자르고 뒤집은 뒤에 따로 한다. 한 번에 하면 순서가 바뀔 수 있다.
    if (turned) p = sharp(await p.png().toBuffer()).rotate(90);
    return writeWebp(p, path.join(dir, file));
  };
  const bodySize = await cut(objectPng(def.frames[0]), bb, 'frame-1.webp', false);
  // 뒤집는 도구는 뒤집은 그림으로 저장해 둔다. 화면에서는 그대로 놓고 돌리기만 하면 된다.
  const toolSize = await cut(objectPng(def.tool), tb, 'tool.webp', motion.flip);
  // 뒤집은 그림을 저장했으므로 화면에서 다시 뒤집지 않게 한다. 축의 자리는 뒤집은 그림 기준이다.
  motion.flip = false;
  return { images: ['frame-1.webp'], tool: 'tool.webp', motion: round(motion),
    unique: [{ file: 'frame-1.webp', size: bodySize }, { file: 'tool.webp', size: toolSize }], canvas: turned ? [bh, bw] : [bw, bh] };
}

/* ---------- 소리 ---------- */

const SR = 16000, HOP = 0.02, SKIP_HEAD = 15, SKIP_TAIL = 10;
const db = (v) => 20 * Math.log10(Math.max(v, 1e-7));

// 원본 폴더 아래를 깊이에 상관없이 뒤진다(쓴 영상은 사용/배경, 사용/오브젝트 에 있다).
function findSource(num) {
  const hits = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.startsWith(num + '_') && e.name.endsWith('.mp4')) hits.push(p);
    }
  };
  walk(SRC);
  if (hits.length !== 1) throw new Error(`${num}: 원본 영상을 찾지 못했거나 여러 개다`);
  return hits[0];
}

function decode(file, hp) {
  const af = hp ? ['-af', `highpass=f=${hp}`] : [];
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', String(SR), ...af, '-f', 's16le', '-'],
    { maxBuffer: 1 << 30 });
  return new Int16Array(raw.buffer, raw.byteOffset, Math.floor(raw.length / 2));
}

function envelope(pcm) {
  const hop = Math.round(SR * HOP), n = Math.floor(pcm.length / hop), env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * hop, e = j + hop; j < e; j++) s += pcm[j] * pcm[j];
    env[i] = db(Math.sqrt(s / hop) / 32768);
  }
  return env;
}

function levels(env, from, to) {
  const sorted = Float32Array.from(env.subarray(from, to)).sort();
  return { floor: sorted[Math.floor(sorted.length * 0.2)], top: sorted[Math.floor(sorted.length * 0.97)] };
}

// 이어지는 소리: 문턱을 넘어 있는 구간을 찾고 짧은 틈을 메워 "한 번 우는 소리"로 묶는다.
function findEvents(env, p) {
  const from = Math.round(SKIP_HEAD / HOP), to = env.length - Math.round(SKIP_TAIL / HOP);
  const { floor, top } = levels(env, from, to);
  const on = floor + (top - floor) * p.k, off = on - 3;
  const raw = [];
  let a = false, start = 0;
  for (let i = from; i < to; i++) {
    const was = a;
    a = a ? env[i] > off : env[i] > on;
    if (a && !was) start = i;
    if (!a && was) raw.push([start, i]);
  }
  const merged = [];
  for (const r of raw) {
    const last = merged[merged.length - 1];
    if (last && (r[0] - last[1]) * HOP <= p.gap) last[1] = r[1]; else merged.push([...r]);
  }
  return merged.map(([s, e], i) => {
    let peak = -200;
    for (let j = s; j < e; j++) if (env[j] > peak) peak = env[j];
    const before = i ? (s - merged[i - 1][1]) * HOP : 99, after = i < merged.length - 1 ? (merged[i + 1][0] - e) * HOP : 99;
    return { start: s * HOP, end: e * HOP, dur: (e - s) * HOP, peak, before, after, floor, top };
  });
}

// 치는 소리: 문턱을 넘는 봉우리를 찾는다.
function findStrikes(env, p) {
  const from = Math.round(SKIP_HEAD / HOP), to = env.length - Math.round(SKIP_TAIL / HOP);
  const { floor, top } = levels(env, from, to);
  const on = floor + (top - floor) * p.k, w = Math.round(p.strike / HOP), out = [];
  for (let i = from; i < to; i++) {
    if (env[i] < on) continue;
    let peak = true;
    for (let j = Math.max(0, i - w); j <= Math.min(env.length - 1, i + w) && peak; j++) {
      if (env[j] > env[i] || (env[j] === env[i] && j < i)) peak = false;
    }
    if (peak) out.push({ at: i * HOP, peak: env[i], floor, top });
  }
  // 봉우리보다 조금 앞, 소리가 솟기 시작하는 곳을 시작점으로 삼는다.
  return out.map((s, i) => {
    let j = Math.round(s.at / HOP);
    while (j > 0 && s.at - j * HOP < 0.2 && env[j - 1] < env[j] - 0.5) j--;
    const next = i < out.length - 1 ? out[i + 1].at : s.at + 99, prev = i ? out[i - 1].at : -99;
    return { ...s, start: j * HOP, before: s.at - prev, after: next - s.at };
  });
}

// 후보에 점수를 매긴다. 길이가 알맞고, 앞뒤가 조용하고, 소리가 큰 것이 좋다.
function rankEvents(events, p) {
  return events
    .filter((e) => e.dur >= p.min && e.dur <= p.max && e.before >= p.quiet && e.after >= p.quiet)
    .map((e) => ({ ...e, score: (e.peak - e.top) - Math.abs(e.dur - p.ideal) * 3 + Math.min(e.before, 2) + Math.min(e.after, 2) }))
    .sort((a, b) => b.score - a.score);
}
function rankStrikes(strikes, p) {
  return strikes
    .filter((s) => s.after >= Math.min(p.length, 0.2))
    .map((s) => ({ ...s, score: (s.peak - s.top) + Math.min(s.after, p.length) / p.length * 6 + Math.min(s.before, p.length) / p.length * 2 }))
    .sort((a, b) => b.score - a.score);
}

function measure(file, start, length, pre) {
  // volumedetect 의 결과는 stderr 로 나온다.
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-ss', start.toFixed(3), '-t', length.toFixed(3), '-i', file, '-vn',
    '-af', [...pre, 'volumedetect'].join(','), '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const text = String(r.stderr || '');
  const max = /max_volume:\s*(-?[\d.]+) dB/.exec(text), mean = /mean_volume:\s*(-?[\d.]+) dB/.exec(text);
  if (!max || !mean) throw new Error('음량을 재지 못했다: ' + file);
  return { max: +max[1], mean: +mean[1] };
}

// 소리 파일의 크기 기준(dB). 범종이 묻히지 않게 2026-11-29 에 둘 다 6dB 낮췄다(전에는 -27, -3).
const BG_MEAN = -33; // 배경: 평균 크기
// 배경 소리의 길이(초). 60초 조각은 되풀이되는 것이 들려서 2026-11-30 에 5분으로 늘렸다.
// 영상이 짧으면 앞(15초)과 뒤(10초)를 뺀 나머지를 모두 쓴다.
const BG_SECONDS = 300;
const OBJ_PEAK = -9; // 오브젝트: 가장 큰 순간의 크기. 조각마다 peak 로 따로 정할 수 있다

function renderClip(file, out, start, length, o) {
  const pre = o.filters ?? (o.hp ? [`highpass=f=${o.hp}`] : []);
  const m = measure(file, start, length, pre);
  let gain = o.targetMean !== undefined ? o.targetMean - m.mean : o.targetPeak - m.max;
  gain = Math.min(gain, -1.5 - m.max);
  const filters = [...pre, `volume=${gain.toFixed(2)}dB`];
  if (o.fadeIn) filters.push(`afade=t=in:st=0:d=${o.fadeIn}`);
  if (o.fadeOut) filters.push(`afade=t=out:st=${Math.max(0, length - o.fadeOut).toFixed(3)}:d=${o.fadeOut}`);
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', start.toFixed(3), '-t', length.toFixed(3), '-i', file, '-vn',
    '-af', filters.join(','), '-ac', o.stereo ? '2' : '1', '-ar', '44100', '-b:a', o.bitrate, out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg 실패: ' + r.stderr);
  return { gain, size: fs.statSync(out).size, max: m.max, mean: m.mean };
}

// 배경: 음량이 가장 고른 구간을 고른다(시험 페이지와 같은 방법).
function pickBackground(env, length) {
  const n = Math.round(length / HOP), first = Math.round(SKIP_HEAD / HOP), last = env.length - Math.round(SKIP_TAIL / HOP) - n;
  if (last < first) throw new Error('영상이 너무 짧다');
  let best = first, bestScore = -Infinity;
  const step = Math.round(1 / HOP);
  for (let s = first; s <= last; s += step) {
    let sum = 0, sq = 0;
    for (let i = s; i < s + n; i += 5) { sum += env[i]; sq += env[i] * env[i]; }
    const c = Math.ceil(n / 5), mean = sum / c, score = -Math.sqrt(Math.max(0, sq / c - mean * mean));
    if (score > bestScore) { best = s; bestScore = score; }
  }
  return best * HOP;
}

/* ---------- 실행 ---------- */

const fmt = (n, d = 2) => n.toFixed(d).padStart(7);

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const manifestFile = path.join(OUT, 'manifest.json');
  const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, 'utf8')) : { backgrounds: {}, objects: {} };

  if (only('--images')) {
    for (const b of BACKGROUNDS) {
      const dir = path.join(OUT, 'background', b.id);
      fs.mkdirSync(dir, { recursive: true });
      const size = await writeWebp(sharp(path.join(IMG, 'bg', b.name + '.png')).resize(1920, 1080, { fit: 'cover' }), path.join(dir, 'image.webp'), 84);
      manifest.backgrounds[b.id] = { ...(manifest.backgrounds[b.id] || {}), id: b.id, name: b.name, source_title: b.name, image: 'image.webp' };
      console.log(`배경 그림 ${b.id.padEnd(13)} ${(size / 1024).toFixed(0)}KB`);
    }
    for (const o of OBJECTS) {
      const dir = path.join(OUT, 'object', o.id);
      fs.mkdirSync(dir, { recursive: true });
      const r = o.tool ? await buildStrike(o, dir) : await buildFrames(o, dir);
      manifest.objects[o.id] = { ...(manifest.objects[o.id] || {}), id: o.id, name: o.name, source_title: o.source,
        images: r.images, tool: r.tool || null, motion: r.motion || null,
        base_height: o.baseHeight, default_interval: o.interval, jitter: o.jitter, frame_seconds: o.frameSeconds };
      console.log(`오브젝트 그림 ${o.id.padEnd(8)} 판 ${r.canvas.join('x')}  ` + r.unique.map((u) => `${u.file} ${(u.size / 1024).toFixed(0)}KB`).join(', '));
      if (r.motion) console.log('  motion ' + JSON.stringify(r.motion));
    }
  }

  if (only('--sounds') || args.has('--analyze')) {
    const analyzeOnly = args.has('--analyze');
    if (!analyzeOnly) {
      for (const b of BACKGROUNDS) {
        const file = findSource(b.num), env = envelope(decode(file, 0));
        const length = Math.floor(Math.min(BG_SECONDS, env.length * HOP - SKIP_HEAD - SKIP_TAIL));
        const start = pickBackground(env, length);
        const dir = path.join(OUT, 'background', b.id);
        fs.mkdirSync(dir, { recursive: true });
        const r = renderClip(file, path.join(dir, 'sound.mp3'), start, length, { hp: 0, stereo: true, bitrate: '128k', targetMean: BG_MEAN });
        manifest.backgrounds[b.id] = { ...(manifest.backgrounds[b.id] || {}), id: b.id, name: b.name, source_title: b.name, sound: 'sound.mp3' };
        console.log(`배경 소리 ${b.id.padEnd(13)} 시작 ${fmt(start, 1)}초 길이 ${length}초 조정 ${fmt(r.gain, 1)}dB ${(r.size / 1024).toFixed(0)}KB`);
      }
    }
    for (const o of OBJECTS) {
      const p = o.sound, file = findSource(o.num);
      let start, length, fadeOut, note;
      if (p.manual) {
        ({ start, length, fadeOut } = p.manual);
        note = '직접 지정한 구간';
        console.log(`
${o.id}: 직접 지정한 구간`);
      } else if (p.strike) {
        const env = envelope(decode(file, p.hp));
        const ranked = rankStrikes(findStrikes(env, p), p);
        console.log(`\n${o.id}: 치는 소리 ${ranked.length}개 후보 (위에서부터 좋은 순)`);
        ranked.slice(0, 6).forEach((s, i) => console.log(`  ${i} 시작 ${fmt(s.start)}초 봉우리 ${fmt(s.peak, 1)}dB 앞 ${fmt(s.before)}초 뒤 ${fmt(s.after)}초 점수 ${fmt(s.score)}`));
        const s = ranked[p.pick || 0];
        if (!s) { console.log('  후보 없음'); continue; }
        start = Math.max(0, s.start - 0.015);
        length = Math.min(p.length, s.after - 0.03 + (s.at - start));
        fadeOut = Math.min(p.fadeOut, length * 0.6);
        note = `봉우리 ${s.at.toFixed(2)}초`;
      } else {
        const env = envelope(decode(file, p.hp));
        const ranked = rankEvents(findEvents(env, p), p);
        console.log(`\n${o.id}: 우는 소리 ${ranked.length}개 후보 (위에서부터 좋은 순)`);
        ranked.slice(0, 6).forEach((e, i) => console.log(`  ${i} 시작 ${fmt(e.start)}초 길이 ${fmt(e.dur)}초 봉우리 ${fmt(e.peak, 1)}dB 앞 ${fmt(e.before)}초 뒤 ${fmt(e.after)}초 점수 ${fmt(e.score)}`));
        const e = ranked[p.pick || 0];
        if (!e) { console.log('  후보 없음'); continue; }
        start = Math.max(0, e.start - 0.06);
        length = e.dur + 0.06 + Math.min(p.tail, Math.max(0.1, e.after - 0.05));
        fadeOut = Math.min(p.tail, length * 0.5);
        note = `바탕 ${e.floor.toFixed(1)}dB 큰소리 ${e.top.toFixed(1)}dB`;
      }
      if (analyzeOnly) { console.log(`  → 고름: 시작 ${fmt(start)}초 길이 ${fmt(length)}초 (${note})`); continue; }
      const dir = path.join(OUT, 'object', o.id);
      fs.mkdirSync(dir, { recursive: true });
      const r = renderClip(file, path.join(dir, 'sound.mp3'), start, length, { hp: p.hp, filters: p.manual?.filters, stereo: false, bitrate: '96k', targetPeak: p.manual?.peak ?? OBJ_PEAK, fadeIn: 0.008, fadeOut });
      manifest.objects[o.id] = { ...(manifest.objects[o.id] || {}), id: o.id, name: o.name, source_title: o.source, sound: 'sound.mp3',
        sound_seconds: Math.round(length * 100) / 100 };
      console.log(`  → 저장: 시작 ${fmt(start)}초 길이 ${fmt(length)}초 조정 ${fmt(r.gain, 1)}dB ${(r.size / 1024).toFixed(0)}KB (${note})`);
    }
  }

  if (!args.has('--analyze')) fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });
