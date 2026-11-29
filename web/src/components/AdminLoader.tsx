'use client';

import dynamic from 'next/dynamic';

// 로그인 상태는 브라우저에만 있으므로 서버에서는 그리지 않는다.
const Admin = dynamic(() => import('./Admin'), { ssr: false });

export default function AdminLoader() {
  return <Admin />;
}
