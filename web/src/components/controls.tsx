'use client';

import { useId } from 'react';

type SliderProps = {
  label: string;
  value: number; // 0~1
  onChange: (v: number) => void;
  hideLabel?: boolean;
  valueText?: string;
  ends?: [string, string]; // 막대의 양 끝에 적는 말
  className?: string;
};

// 음량과 빠르기에 쓰는 막대. 값은 0~1 로 주고받는다.
export function Slider({ label, value, onChange, hideLabel, valueText, ends, className }: SliderProps) {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div className={`slider${className ? ' ' + className : ''}`}>
      {!hideLabel && (
        <div className="slider-head">
          <label htmlFor={id}>{label}</label>
          <span className="sub">{valueText ?? `${percent}%`}</span>
        </div>
      )}
      <input
        id={id}
        type="range"
        min={0}
        max={1000}
        step={1}
        value={Math.round(value * 1000)}
        aria-label={hideLabel ? label : undefined}
        aria-valuetext={valueText ?? `${percent}%`}
        style={{ '--fill': `${value * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value) / 1000)}
      />
      {ends && (
        <div className="slider-ends sub">
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </div>
      )}
    </div>
  );
}

type SwitchProps = {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
};

// 색만으로 구분하지 않도록 "켬"과 "끔"을 함께 적는다.
export function Switch({ label, description, checked, onChange }: SwitchProps) {
  const id = useId();
  return (
    <div className="switch-row">
      <div className="switch-head">
        <span id={id}>{label}</span>
        <span className="sub">{checked ? '켬' : '끔'}</span>
        <button
          type="button"
          role="switch"
          aria-checked={checked}
          aria-labelledby={id}
          className="switch"
          onClick={() => onChange(!checked)}
        >
          <span className="switch-knob" />
        </button>
      </div>
      <p className="sub">{description}</p>
    </div>
  );
}
