// 그림 기호. 모두 1.5px 선으로 그리고 끝을 둥글게 한다.
const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export function IconSpeaker({ muted = false }: { muted?: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" {...base}>
      <path d="M3.5 8h2.6l3.6-3v10l-3.6-3H3.5z" />
      {muted ? <path d="M13 8l4 4M17 8l-4 4" /> : <path d="M12.6 7.4a3.6 3.6 0 0 1 0 5.2M14.9 5.4a6.6 6.6 0 0 1 0 9.2" />}
    </svg>
  );
}

export function IconClose() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" {...base}>
      <path d="M2.5 2.5l7 7M9.5 2.5l-7 7" />
    </svg>
  );
}
