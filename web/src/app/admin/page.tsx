import type { Metadata } from 'next';
import AdminLoader from '@/components/AdminLoader';

export const metadata: Metadata = {
  title: '관리 | 자연의 소리 ASMR',
  robots: { index: false, follow: false },
};

export default function AdminPage() {
  return <AdminLoader />;
}
