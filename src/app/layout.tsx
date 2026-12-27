import type { Metadata } from 'next';
import { preloadFonts } from '@/lib/preload-fonts';
import './fonts.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'শিক্ষাঘর', template: '%s · শিক্ষাঘর' },
  description: 'স্কুল, মাদ্রাসা, কলেজ ও কোচিংয়ের জন্য শিক্ষা ব্যবস্থাপনা সফটওয়্যার',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  preloadFonts('hind-siliguri-bengali-400', 'hind-siliguri-bengali-600');
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
