'use client';

import { useEffect, useRef } from 'react';
import { fileUrl } from '@/lib/supabase';
import { getEngine } from '@/lib/audio';
import type { Asset } from '@/lib/types';

// 화면을 그릴 때마다 부르는 함수들. 풍경 영역이 한 번에 돌린다.
export type Ticker = Map<string, () => void>;

type Props = {
  asset: Asset;
  tickKey: string;
  ticker: Ticker;
  voiceKey?: string; // 소리 엔진에서 이 오브젝트를 가리키는 값. 없으면 가만히 있는 모습만 보여 준다
  flip?: boolean; // 참이면 좌우로 뒤집어 그린다. 치는 도구도 함께 뒤집힌다
};

const smooth = (t: number) => t * t * (3 - 2 * t);

// 오브젝트 한 개의 그림. 높이는 바깥에서 정하고, 폭은 첫 그림의 비율을 따른다.
// 소리가 울릴 때의 움직임은 리액트를 거치지 않고 그림에 바로 적용한다.
export default function ObjectArt({ asset, tickKey, ticker, voiceKey, flip }: Props) {
  const frames = useRef<(HTMLImageElement | null)[]>([]);
  const tool = useRef<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement | null>(null);
  const shown = useRef(0);
  const motion = asset.motion;
  const count = asset.image_paths.length;
  const frameSeconds = asset.frame_seconds;

  useEffect(() => {
    const showFrame = (i: number) => {
      if (shown.current === i) return;
      frames.current.forEach((el, j) => {
        if (el) el.style.visibility = j === i ? 'visible' : 'hidden';
      });
      shown.current = i;
    };

    const tick = () => {
      const v = voiceKey ? getEngine().visual(voiceKey) : null;
      const p = v?.sincePrev ?? null; // 울리기 시작한 뒤 지난 시간
      const n = v?.untilNext ?? null; // 다음에 울릴 때까지 남은 시간

      if (!motion) {
        // 그림 바꾸기: 울리는 동안 차례로 넘기고, 끝나면 첫 장으로 돌아간다.
        const ringing = v !== null && p !== null && p >= 0 && p < Math.max(0.15, v.prevDur - 0.2);
        showFrame(ringing && count > 1 ? (1 + Math.floor(p / frameSeconds)) % count : 0);
        return;
      }

      // 치는 도구: 뒤로 당겼다가 휘둘러 치고 돌아온다.
      const rest = motion.rest_angle;
      const hit = motion.hit_angle;
      const windup = motion.windup_angle ?? 0;
      const windupSec = motion.windup_seconds ?? 0;
      const swing = motion.swing_seconds ?? 0.1;
      const recover = motion.recover_seconds ?? 0.15;
      let angle = rest;
      if (n !== null && n >= 0 && n < swing) {
        const t = 1 - n / swing;
        angle = rest + windup + (hit - rest - windup) * t * t;
      } else if (n !== null && windup && n < swing + windupSec) {
        angle = rest + windup * smooth((swing + windupSec - n) / windupSec);
      } else if (p !== null && p >= 0 && p < recover) {
        angle = motion.ring
          ? rest + (hit - rest) * Math.exp(-2.2 * p) * Math.cos(5.5 * p)
          : hit + (rest - hit) * Math.min(1, p / recover);
      }
      if (tool.current) tool.current.style.transform = `rotate(${angle.toFixed(2)}deg)`;
      if (body.current && motion.body_wobble) {
        const wobble = p !== null && p >= 0 && p < 3 ? motion.body_wobble * Math.exp(-1.4 * p) * Math.sin(7 * p) : 0;
        body.current.style.transform = `rotate(${wobble.toFixed(2)}deg)`;
      }
    };

    ticker.set(tickKey, tick);
    tick();
    return () => {
      ticker.delete(tickKey);
    };
  }, [ticker, tickKey, voiceKey, motion, count, frameSeconds]);

  return (
    <div className="art" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
      <div
        className="art-body"
        ref={body}
        style={motion?.body_pivot ? { transformOrigin: `${motion.body_pivot.x * 100}% ${motion.body_pivot.y * 100}%` } : undefined}
      >
        {asset.image_paths.map((path, i) => (
          // eslint-disable-next-line @next/next/no-img-element -- 저장소의 그림을 그대로 쓴다
          <img
            key={i}
            ref={(el) => {
              frames.current[i] = el;
            }}
            className={i === 0 ? 'art-frame art-frame-first' : 'art-frame'}
            style={{ visibility: i === 0 ? 'visible' : 'hidden' }}
            src={fileUrl(path)}
            alt=""
            draggable={false}
          />
        ))}
      </div>
      {motion && (
        <div
          className="art-tool"
          ref={tool}
          style={{
            left: `${motion.tool_box.x * 100}%`,
            top: `${motion.tool_box.y * 100}%`,
            width: `${motion.tool_box.width * 100}%`,
            transformOrigin: `${motion.pivot.x * 100}% ${motion.pivot.y * 100}%`,
            transform: `rotate(${motion.rest_angle}deg)`,
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 저장소의 그림을 그대로 쓴다 */}
          <img src={fileUrl(motion.tool_path)} alt="" draggable={false} style={motion.flip ? { transform: 'scaleX(-1)' } : undefined} />
        </div>
      )}
    </div>
  );
}
