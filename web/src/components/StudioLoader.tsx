'use client';

import dynamic from 'next/dynamic';

// 저장한 풍경은 브라우저에만 있으므로 서버에서는 그리지 않는다.
const Studio = dynamic(() => import('./Studio'), { ssr: false });

export default function StudioLoader() {
  return <Studio />;
}
