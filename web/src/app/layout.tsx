import type { Metadata, Viewport } from 'next';
import { Gowun_Batang, Gowun_Dodum } from 'next/font/google';
import './globals.css';

// 두 글꼴 모두 SIL 오픈 폰트 라이선스(OFL 1.1)다.
const batang = Gowun_Batang({ weight: '700', subsets: ['latin'], variable: '--font-batang', display: 'swap' });
const dodum = Gowun_Dodum({ weight: '400', subsets: ['latin'], variable: '--font-dodum', display: 'swap' });

export const metadata: Metadata = {
  title: '자연의 소리 ASMR',
  description: '국립공원의 자연의 소리를 그림으로 골라 배치해서 나만의 ASMR 풍경을 만드는 곳',
};

export const viewport: Viewport = {
  themeColor: '#2B3040',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="ko" className={`${batang.variable} ${dodum.variable}`}>
      <body>{children}</body>
    </html>
  );
}
