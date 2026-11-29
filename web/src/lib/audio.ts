// 소리 엔진. 화면 갱신에 기대지 않는다.
// 서서히 켜고 끄기와 간격을 둔 반복은 모두 Web Audio 의 시계에 예약하므로, 창을 최소화하거나 다른 탭으로 가도 이어진다.
import { fileUrl } from './supabase';
import { clamp } from './scene';
import { LIMITS, type Asset, type Scene } from './types';

const FADE = 0.3; // 켜고 끌 때 "틱" 소리가 나지 않게 서서히 바꾸는 시간(초)
const LOOP_FADE = 1.5; // 배경 소리의 끝과 처음을 겹치는 길이(초)
const PAN_MAX = 0.9; // 맨 끝에 놓았을 때 한쪽으로 치우치는 정도
const DEPTH_MIN_GAIN = 0.5; // 가장 작게 줄였을 때의 소리 크기
const DEPTH_MIN_CUT = 2200; // 가장 작게 줄였을 때 남기는 높은 소리의 한계(Hz)
const STRIKE_ONSET = 0.03; // 소리 조각이 시작되고 실제로 울리기까지의 짧은 틈(초)

type Strike = { src: AudioBufferSourceNode; start: number; dur: number };

type Voice = {
  key: string;
  url: string;
  buffer: AudioBuffer | null;
  vol: GainNode;
  filter: BiquadFilterNode;
  depth: GainNode;
  pan: StereoPannerNode;
  interval: number;
  jitter: boolean;
  nextStart: number;
  strikes: Strike[];
};

type Background = { url: string; gain: GainNode; src: AudioBufferSourceNode | null };

// 그림을 움직일 때 쓰는 값. 모두 소리 시계 기준의 초다.
export type Visual = {
  sincePrev: number | null; // 가장 최근에 울리기 시작한 뒤 지난 시간
  prevDur: number; // 그 소리의 길이
  untilNext: number | null; // 다음에 울릴 때까지 남은 시간
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private gate!: GainNode;
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private loops = new Map<string, Promise<AudioBuffer>>();
  private voices = new Map<string, Voice>();
  private bg: Background | null = null;
  private playing = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  private suspendTimer: ReturnType<typeof setTimeout> | null = null;

  // 사용자가 누른 순간에 불러야 한다. 브라우저는 그 전에는 소리를 켜지 못하게 막는다.
  unlock(): void {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new Ctx();
      this.ctx = ctx;
      this.master = ctx.createGain();
      // 여러 소리가 겹쳐도 깨지지 않게 막는다.
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 12;
      limiter.attack.value = 0.005;
      limiter.release.value = 0.2;
      this.gate = ctx.createGain();
      this.gate.gain.value = 0;
      this.master.connect(limiter);
      limiter.connect(this.gate);
      this.gate.connect(ctx.destination);
      this.timer = setInterval(() => this.schedule(), 200);
      document.addEventListener('visibilitychange', () => this.schedule());
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  // 풍경의 지금 상태에 소리를 맞춘다. 값이 바뀔 때마다 부르면 된다.
  sync(scene: Scene | null, assets: Map<string, Asset>, playing: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.master.gain.setTargetAtTime(scene ? scene.masterVolume : 0, now, 0.03);

    // 배경
    const bgAsset = scene && scene.background.type === 'image' ? assets.get(scene.background.assetId) : undefined;
    const bgUrl = bgAsset && bgAsset.kind === 'background' ? fileUrl(bgAsset.sound_path) : null;
    const bgVolume = scene && scene.background.type === 'image' ? scene.background.volume : 0;
    if ((this.bg?.url ?? null) !== bgUrl) {
      this.stopBackground();
      if (bgUrl) this.startBackground(bgUrl, bgVolume);
    } else if (this.bg) {
      this.bg.gain.gain.setTargetAtTime(bgVolume, now, 0.05);
    }

    // 오브젝트
    const seen = new Set<string>();
    for (const o of scene?.objects ?? []) {
      const asset = assets.get(o.assetId);
      if (!asset || asset.kind !== 'object') continue; // 목록에서 지워졌거나 숨겨진 것은 건너뛴다
      seen.add(o.key);
      const url = fileUrl(asset.sound_path);
      let v = this.voices.get(o.key);
      if (v && v.url !== url) {
        this.removeVoice(v);
        v = undefined;
      }
      if (!v) v = this.addVoice(o.key, url, o.interval, asset.jitter);
      v.vol.gain.setTargetAtTime(o.volume, now, 0.03);
      v.pan.pan.setTargetAtTime(o.pan ? clamp((o.x - 0.5) * 2, -1, 1) * PAN_MAX : 0, now, 0.05);
      // 원근감: 기본 크기보다 작을 때만 멀어진다. 크게 키워도 더 커지지 않는다.
      const t = o.depth ? clamp((o.scale - LIMITS.scaleMin) / (1 - LIMITS.scaleMin), 0, 1) : 1;
      v.depth.gain.setTargetAtTime(DEPTH_MIN_GAIN + (1 - DEPTH_MIN_GAIN) * t, now, 0.08);
      v.filter.frequency.setTargetAtTime(DEPTH_MIN_CUT * Math.pow(20000 / DEPTH_MIN_CUT, t), now, 0.08);
      v.jitter = asset.jitter;
      if (v.interval !== o.interval) {
        v.interval = o.interval;
        this.replan(v);
      }
    }
    for (const v of [...this.voices.values()]) if (!seen.has(v.key)) this.removeVoice(v);

    if (playing !== this.playing) {
      if (playing) this.play();
      else this.pause();
    }
    this.schedule();
  }

  // 그림을 움직이는 쪽에서 화면을 그릴 때마다 부른다. 멈춰 있으면 null.
  visual(key: string): Visual | null {
    const ctx = this.ctx;
    const v = this.voices.get(key);
    if (!ctx || !v || !this.playing) return null;
    const now = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0);
    let prev: Strike | null = null;
    let next: number | null = null;
    for (const s of v.strikes) {
      const onset = s.start + STRIKE_ONSET;
      if (onset <= now) {
        if (!prev || s.start > prev.start) prev = s;
      } else if (next === null || onset < next) next = onset;
    }
    if (next === null && v.buffer) next = v.nextStart + STRIKE_ONSET;
    return {
      sincePrev: prev ? now - (prev.start + STRIKE_ONSET) : null,
      prevDur: prev ? prev.dur : 0,
      untilNext: next === null ? null : next - now,
    };
  }

  // 페이지를 떠날 때 부른다.
  stop(): void {
    if (!this.ctx) return;
    this.playing = false;
    for (const v of this.voices.values()) this.cancelPending(v, true);
    this.gate.gain.cancelScheduledValues(this.ctx.currentTime);
    this.gate.gain.value = 0;
    void this.ctx.suspend();
  }

  /* ---------- 켜고 끄기 ---------- */

  private play(): void {
    const ctx = this.ctx!;
    this.playing = true;
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    this.suspendTimer = null;
    void ctx.resume();
    const now = ctx.currentTime;
    this.gate.gain.cancelScheduledValues(now);
    this.gate.gain.setValueAtTime(this.gate.gain.value, now);
    this.gate.gain.linearRampToValueAtTime(1, now + FADE);
    // 다시 켤 때 모든 오브젝트가 한꺼번에 울리지 않게 조금씩 어긋나게 시작한다.
    for (const v of this.voices.values()) {
      this.cancelPending(v, true);
      v.nextStart = now + 0.15 + Math.random() * Math.min(v.interval, 3);
    }
  }

  private pause(): void {
    const ctx = this.ctx!;
    this.playing = false;
    const now = ctx.currentTime;
    this.gate.gain.cancelScheduledValues(now);
    this.gate.gain.setValueAtTime(this.gate.gain.value, now);
    this.gate.gain.linearRampToValueAtTime(0, now + FADE);
    if (this.suspendTimer) clearTimeout(this.suspendTimer);
    this.suspendTimer = setTimeout(() => {
      if (this.playing) return;
      for (const v of this.voices.values()) this.cancelPending(v, true);
      void ctx.suspend();
    }, FADE * 1000 + 80);
  }

  /* ---------- 오브젝트 ---------- */

  private addVoice(key: string, url: string, interval: number, jitter: boolean): Voice {
    const ctx = this.ctx!;
    const vol = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.5;
    filter.frequency.value = 20000;
    const depth = ctx.createGain();
    const pan = ctx.createStereoPanner();
    vol.gain.value = 0;
    vol.connect(filter);
    filter.connect(depth);
    depth.connect(pan);
    pan.connect(this.master);
    const v: Voice = { key, url, buffer: null, vol, filter, depth, pan, interval, jitter, nextStart: ctx.currentTime + 0.08, strikes: [] };
    this.voices.set(key, v);
    this.load(url).then(
      (buffer) => {
        if (this.voices.get(key) !== v) return; // 받는 사이에 빠진 경우
        v.buffer = buffer;
        v.nextStart = Math.max(v.nextStart, ctx.currentTime + 0.05);
        this.schedule();
      },
      (err) => console.warn('소리를 받지 못했습니다:', url, err),
    );
    return v;
  }

  private removeVoice(v: Voice): void {
    const ctx = this.ctx!;
    this.voices.delete(v.key);
    v.vol.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
    setTimeout(() => {
      this.cancelPending(v, true);
      v.pan.disconnect();
    }, 500);
  }

  // 아직 울리지 않은 예약을 지운다. all 이면 울리는 중인 것도 멈춘다.
  private cancelPending(v: Voice, all: boolean): void {
    const now = this.ctx!.currentTime;
    v.strikes = v.strikes.filter((s) => {
      if (!all && s.start <= now + 0.02) return true;
      try {
        s.src.stop();
      } catch {
        /* 이미 끝난 소리 */
      }
      s.src.disconnect();
      return false;
    });
  }

  private gap(v: Voice): number {
    // 살아 있는 것의 소리는 간격을 20% 안팎으로 흔들어 기계적으로 들리지 않게 한다.
    return v.interval * (v.jitter ? 0.8 + Math.random() * 0.4 : 1);
  }

  // 빠르기가 바뀌면 아직 울리지 않은 예약을 버리고, 마지막으로 울린 소리가 끝난 때부터 새 간격으로 다시 잡는다.
  private replan(v: Voice): void {
    const now = this.ctx!.currentTime;
    this.cancelPending(v, false);
    const last = v.strikes[v.strikes.length - 1];
    v.nextStart = Math.max(now + 0.05, last ? last.start + last.dur + this.gap(v) : now + 0.05);
  }

  // 조금 앞의 것까지만 미리 예약한다. 탭이 가려지면 타이머가 느려지므로 더 멀리까지 예약해 둔다.
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing) return;
    const now = ctx.currentTime;
    const ahead = document.hidden ? 5 : 0.8;
    for (const v of this.voices.values()) {
      if (!v.buffer) continue;
      v.strikes = v.strikes.filter((s) => s.start + s.dur > now - 6);
      while (v.nextStart < now + ahead) {
        const start = Math.max(v.nextStart, now + 0.02);
        const src = ctx.createBufferSource();
        src.buffer = v.buffer;
        src.connect(v.vol);
        src.start(start);
        v.strikes.push({ src, start, dur: v.buffer.duration });
        v.nextStart = start + v.buffer.duration + this.gap(v);
      }
    }
  }

  /* ---------- 배경 ---------- */

  private startBackground(url: string, volume: number): void {
    const ctx = this.ctx!;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.master);
    const bg: Background = { url, gain, src: null };
    this.bg = bg;
    this.loadLoop(url).then(
      (buffer) => {
        if (this.bg !== bg) return; // 받는 사이에 배경이 바뀐 경우
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.connect(gain);
        src.start();
        bg.src = src;
        gain.gain.setTargetAtTime(volume, ctx.currentTime, 0.4);
      },
      (err) => console.warn('배경 소리를 받지 못했습니다:', url, err),
    );
  }

  private stopBackground(): void {
    const ctx = this.ctx!;
    const bg = this.bg;
    this.bg = null;
    if (!bg) return;
    bg.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
    setTimeout(() => {
      try {
        bg.src?.stop();
      } catch {
        /* 이미 끝난 소리 */
      }
      bg.gain.disconnect();
    }, 1800);
  }

  /* ---------- 소리 파일 ---------- */

  // 같은 소리를 여러 번 써도 파일은 한 번만 받는다.
  private load(url: string): Promise<AudioBuffer> {
    let p = this.buffers.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.arrayBuffer();
        })
        .then((data) => this.ctx!.decodeAudioData(data));
      p.catch(() => this.buffers.delete(url)); // 실패하면 다음에 다시 받게 한다
      this.buffers.set(url, p);
    }
    return p;
  }

  // 끝부분을 처음에 겹쳐, 끊김 없이 반복되는 소리를 만든다.
  private loadLoop(url: string): Promise<AudioBuffer> {
    let p = this.loops.get(url);
    if (!p) {
      p = this.load(url).then((buf) => {
        const sr = buf.sampleRate;
        const trim = Math.floor(sr * 0.08);
        const fade = Math.floor(sr * Math.min(LOOP_FADE, buf.duration / 4));
        const usable = buf.length - trim * 2;
        const len = usable - fade;
        const out = this.ctx!.createBuffer(buf.numberOfChannels, len, sr);
        for (let c = 0; c < buf.numberOfChannels; c++) {
          const src = buf.getChannelData(c).subarray(trim, trim + usable);
          const dst = out.getChannelData(c);
          dst.set(src.subarray(0, len));
          for (let i = 0; i < fade; i++) {
            const t = i / fade;
            dst[i] = src[i] * Math.sin((t * Math.PI) / 2) + src[len + i] * Math.cos((t * Math.PI) / 2);
          }
        }
        return out;
      });
      p.catch(() => this.loops.delete(url));
      this.loops.set(url, p);
    }
    return p;
  }
}

let engine: AudioEngine | null = null;
export function getEngine(): AudioEngine {
  if (!engine) engine = new AudioEngine();
  return engine;
}
