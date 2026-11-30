// 소리 엔진. 화면 갱신에 기대지 않는다.
// 서서히 켜고 끄기와 간격을 둔 반복은 모두 Web Audio 의 시계에 예약하므로, 창을 최소화하거나 다른 탭으로 가도 이어진다.
import { fileUrl } from './supabase';
import { clamp } from './scene';
import { LIMITS, type Asset, type Scene } from './types';

const FADE = 0.3; // 켜고 끌 때 "틱" 소리가 나지 않게 서서히 바꾸는 시간(초)
const LOOP_FADE = 3; // 배경 소리의 끝과 처음을 겹치는 길이(초)
const LOOP_PRELOAD = 15; // 끝나기 이만큼 전에 다음에 틀 것을 미리 준비한다(초)
// 긴 소리를 트는 재생기를 미리 만들어 두는 수. 배경 하나와 계속 이어지는 오브젝트 여럿이 쓰고,
// 이어 붙일 때는 하나가 둘을 쓴다. 모자라면 그때 더 만든다.
const DECKS = 10;
const PAN_MAX = 0.9; // 맨 끝에 놓았을 때 한쪽으로 치우치는 정도
const DEPTH_MIN_GAIN = 0.5; // 가장 작게 줄였을 때의 소리 크기
const DEPTH_MIN_CUT = 2200; // 가장 작게 줄였을 때 남기는 높은 소리의 한계(Hz)
const STRIKE_ONSET = 0.03; // 소리 조각이 시작되고 실제로 울리기까지의 짧은 틈(초)

type Strike = { src: AudioBufferSourceNode; start: number; dur: number };

type Voice = {
  key: string;
  url: string;
  buffer: AudioBuffer | null;
  loop: Loop | null; // 계속 이어지는 오브젝트일 때만 있다. 이때는 buffer 를 쓰지 않는다
  vol: GainNode;
  filter: BiquadFilterNode;
  depth: GainNode;
  pan: StereoPannerNode;
  interval: number;
  jitter: boolean;
  nextStart: number;
  strikes: Strike[];
};

// 배경을 트는 재생기 하나. 배경 소리는 길어서(5분 안팎) 통째로 메모리에 풀지 않고, 받으면서 바로 튼다.
type Deck = {
  el: HTMLAudioElement;
  fade: GainNode; // 끝과 처음을 겹칠 때 쓰는 크기
  vol: GainNode; // 사용자가 정한 배경 소리의 크기
  busy: boolean; // 쓰는 중
  on: boolean; // 재생 중이어야 하는 것(잠깐 멈춤에서 돌아올 때 다시 튼다)
  freeTimer: ReturnType<typeof setTimeout> | null;
};

// 끊김 없이 되풀이되는 긴 소리 하나. 배경과, 계속 이어지는 오브젝트가 쓴다.
type Loop = {
  url: string;
  volume: number; // 재생기의 크기. 배경은 사용자가 정한 값, 오브젝트는 1(크기는 오브젝트 쪽에서 조절한다)
  dest: AudioNode; // 소리를 내보낼 곳
  startedAt: number; // 틀기 시작한 때(소리 시계)
  cur: Deck; // 지금 들리는 것
  next: Deck | null; // 끝과 겹쳐 틀려고 미리 준비한 것
  swapping: boolean; // 끝과 처음을 겹쳐 넘기는 중
  plain: boolean; // 겹쳐 넘기지 못할 때: 끝나면 처음부터 다시 튼다
};

// 끝과 처음을 겹칠 때 전체 크기가 출렁이지 않게 하는 곡선
const CURVE_IN = Float32Array.from({ length: 33 }, (_, i) => Math.sin(((i / 32) * Math.PI) / 2));
const CURVE_OUT = Float32Array.from({ length: 33 }, (_, i) => Math.cos(((i / 32) * Math.PI) / 2));

// 0.1초짜리 무음. 재생기를 사용자가 누른 순간에 한 번 틀어 두는 데 쓴다.
function silentUrl(): string {
  const n = 800; // 8kHz, 8비트, 모노
  const bytes = new Uint8Array(44 + n);
  const view = new DataView(bytes.buffer);
  const put = (at: number, text: string) => {
    for (let i = 0; i < text.length; i++) bytes[at + i] = text.charCodeAt(i);
  };
  put(0, 'RIFF');
  view.setUint32(4, 36 + n, true);
  put(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  put(36, 'data');
  view.setUint32(40, n, true);
  bytes.fill(128, 44);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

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
  private decks: Deck[] = [];
  private silence = '';
  private voices = new Map<string, Voice>();
  private bg: Loop | null = null;
  private loops = new Set<Loop>(); // 지금 돌고 있는 긴 소리 모두(배경 + 계속 이어지는 오브젝트)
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
      // 배경 재생기는 사용자가 누른 지금 만들어 한 번 틀어 둔다.
      // 아이폰 등은 누른 순간에 틀어 본 재생기만 나중에 코드로 틀 수 있게 해 준다.
      this.silence = silentUrl();
      this.decks = Array.from({ length: DECKS }, () => this.makeDeck(this.silence));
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
      if (this.bg) this.stopLoop(this.bg, 0.3, 1800);
      this.bg = bgUrl ? this.startLoop(bgUrl, bgVolume, this.master, 0.4) : null;
    } else if (this.bg && this.bg.volume !== bgVolume) {
      // 배경의 크기는 재생기에서 바로 조절한다.
      this.bg.volume = bgVolume;
      this.bg.cur.vol.gain.setTargetAtTime(bgVolume, now, 0.05);
      this.bg.next?.vol.gain.setTargetAtTime(bgVolume, now, 0.05);
    }

    // 오브젝트
    const seen = new Set<string>();
    for (const o of scene?.objects ?? []) {
      const asset = assets.get(o.assetId);
      if (!asset || asset.kind !== 'object') continue; // 목록에서 지워졌거나 숨겨진 것은 건너뛴다
      seen.add(o.key);
      const url = fileUrl(asset.sound_path);
      let v = this.voices.get(o.key);
      if (v && (v.url !== url || (v.loop !== null) !== asset.continuous)) {
        this.removeVoice(v);
        v = undefined;
      }
      if (!v) v = this.addVoice(o.key, url, o.interval, asset.jitter, asset.continuous);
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
    // 계속 이어지는 오브젝트는 켜져 있는 동안 내내 울리는 것으로 본다. 그림이 쉬지 않고 넘어간다.
    if (v.loop) return { sincePrev: Math.max(0, ctx.currentTime - v.loop.startedAt), prevDur: Infinity, untilNext: null };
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
    for (const d of this.decks) if (d.on) d.el.pause();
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
    for (const d of this.decks) if (d.on) this.playDeck(d);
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
      // 배경 재생기는 소리 시계와 따로 돌아가므로 함께 멈춰 둔다. 그래야 다시 켤 때 멈춘 자리에서 이어진다.
      for (const d of this.decks) if (d.on) d.el.pause();
      void ctx.suspend();
    }, FADE * 1000 + 80);
  }

  /* ---------- 오브젝트 ---------- */

  private addVoice(key: string, url: string, interval: number, jitter: boolean, continuous: boolean): Voice {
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
    const v: Voice = { key, url, buffer: null, loop: null, vol, filter, depth, pan, interval, jitter, nextStart: ctx.currentTime + 0.08, strikes: [] };
    this.voices.set(key, v);
    if (continuous) {
      // 계속 이어지는 오브젝트: 조각을 간격을 두고 울리지 않고, 배경처럼 긴 소리를 끊김 없이 되풀이한다.
      v.loop = this.startLoop(url, 1, vol, 0);
      return v;
    }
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
    if (v.loop) this.stopLoop(v.loop, 0.06, 500);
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
    for (const loop of this.loops) this.tickLoop(loop);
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

  /* ---------- 긴 소리(배경, 계속 이어지는 오브젝트) ---------- */

  private makeDeck(silence: string): Deck {
    const ctx = this.ctx!;
    const el = new Audio();
    el.crossOrigin = 'anonymous'; // 다른 주소의 파일을 소리 엔진에 이으려면 필요하다
    el.preload = 'auto';
    const fade = ctx.createGain();
    const vol = ctx.createGain();
    vol.gain.value = 0;
    ctx.createMediaElementSource(el).connect(fade);
    fade.connect(vol); // vol 을 어디로 내보낼지는 쓸 때 정한다
    const d: Deck = { el, fade, vol, busy: false, on: false, freeTimer: null };
    // 겹쳐 넘기지 못하고 끝까지 간 경우에는 처음부터 다시 튼다.
    el.addEventListener('ended', () => {
      if (!this.playing) return;
      for (const loop of this.loops) {
        if (loop.cur !== d) continue;
        el.currentTime = 0;
        this.playDeck(d);
      }
    });
    el.src = silence;
    el.play().then(
      () => {
        if (!d.busy) el.pause();
      },
      () => {
        /* 누른 순간이 아니면 거부될 수 있다. 그때는 배경을 틀 때 다시 시도한다 */
      },
    );
    return d;
  }

  private takeDeck(dest: AudioNode): Deck {
    let d = this.decks.find((x) => !x.busy);
    if (!d) {
      // 모두 쓰는 중이면 사라지고 있는 것을 바로 비워 쓰고, 그것도 없으면 하나 더 만든다.
      d = this.decks.find((x) => x.freeTimer !== null);
      if (d) this.freeDeck(d);
      else {
        d = this.makeDeck(this.silence);
        this.decks.push(d);
      }
    }
    d.busy = true;
    d.vol.disconnect();
    d.vol.connect(dest);
    return d;
  }

  private freeDeck(d: Deck): void {
    if (d.freeTimer) clearTimeout(d.freeTimer);
    d.freeTimer = null;
    d.el.pause();
    d.el.removeAttribute('src');
    d.el.load();
    d.busy = false;
    d.on = false;
  }

  private freeDeckLater(d: Deck, ms: number): void {
    if (d.freeTimer) clearTimeout(d.freeTimer);
    d.freeTimer = setTimeout(() => this.freeDeck(d), ms);
  }

  private playDeck(d: Deck): Promise<void> {
    d.on = true;
    const p = d.el.play();
    p.catch((err: unknown) => {
      // 파일을 바꾸거나 멈추는 바람에 취소된 것은 문제가 아니다.
      if ((err as { name?: string } | null)?.name !== 'AbortError') console.warn('배경 소리를 틀지 못했습니다:', d.el.src, err);
    });
    return p;
  }

  private setFade(d: Deck, value: number): void {
    d.fade.gain.cancelScheduledValues(0);
    d.fade.gain.setValueAtTime(value, this.ctx!.currentTime);
  }

  // rise: 서서히 커지는 빠르기. 0 이면 바로 제 크기로 튼다(오브젝트는 자기 쪽에서 서서히 키운다).
  private startLoop(url: string, volume: number, dest: AudioNode, rise: number): Loop {
    const now = this.ctx!.currentTime;
    const d = this.takeDeck(dest);
    this.setFade(d, 1);
    if (rise > 0) {
      d.vol.gain.setValueAtTime(0, now);
      d.vol.gain.setTargetAtTime(volume, now, rise);
    } else {
      d.vol.gain.setValueAtTime(volume, now);
    }
    d.el.src = url;
    const loop: Loop = { url, volume, dest, startedAt: now, cur: d, next: null, swapping: false, plain: false };
    this.loops.add(loop);
    if (this.playing) this.playDeck(d);
    else d.on = true; // 켜면 그때 튼다
    return loop;
  }

  // fall: 서서히 줄어드는 빠르기. ms 뒤에 재생기를 비운다.
  private stopLoop(loop: Loop, fall: number, ms: number): void {
    const now = this.ctx!.currentTime;
    this.loops.delete(loop);
    for (const d of [loop.cur, loop.next]) {
      if (!d) continue;
      d.vol.gain.setTargetAtTime(0, now, fall);
      this.freeDeckLater(d, ms);
    }
  }

  // 소리가 끝나 가면 같은 파일을 하나 더 틀어 끝과 처음을 겹친다. 이미 받은 파일이라 새로 전송되지 않는다.
  private tickLoop(bg: Loop): void {
    if (bg.swapping || bg.plain) return;
    const from = bg.cur;
    const total = from.el.duration;
    if (!Number.isFinite(total) || total <= 0) return;
    const fade = Math.min(LOOP_FADE, total / 4);
    const left = total - from.el.currentTime;

    if (!bg.next && left < fade + LOOP_PRELOAD) {
      const d = this.takeDeck(bg.dest);
      this.setFade(d, 0);
      d.vol.gain.setValueAtTime(bg.volume, this.ctx!.currentTime);
      d.el.src = bg.url;
      bg.next = d;
    }
    // 탭이 가려지면 타이머가 느려지므로 조금 일찍 시작한다.
    const to = bg.next;
    if (!to || left > fade + (document.hidden ? 1.3 : 0.4)) return;

    bg.swapping = true;
    this.playDeck(to).then(
      () => {
        if (!this.loops.has(bg)) return; // 그 사이에 빠진 경우
        if (!this.playing) to.el.pause();
        const now = this.ctx!.currentTime;
        const f = clamp(total - from.el.currentTime - 0.1, 0.2, fade);
        to.fade.gain.cancelScheduledValues(0);
        to.fade.gain.setValueCurveAtTime(CURVE_IN, now, f);
        from.fade.gain.cancelScheduledValues(0);
        from.fade.gain.setValueCurveAtTime(CURVE_OUT, now, f);
        bg.cur = to;
        bg.next = null;
        this.freeDeckLater(from, f * 1000 + 300);
        setTimeout(() => {
          bg.swapping = false;
        }, f * 1000 + 300);
      },
      () => {
        if (!this.loops.has(bg)) return;
        this.freeDeck(to);
        bg.next = null;
        bg.swapping = false;
        bg.plain = true;
      },
    );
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
}

let engine: AudioEngine | null = null;
export function getEngine(): AudioEngine {
  if (!engine) engine = new AudioEngine();
  return engine;
}
