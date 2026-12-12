import type { Metadata } from 'next';
import { Hind_Siliguri } from 'next/font/google';
import './globals.css';

const hind = Hind_Siliguri({ subsets: ['bengali', 'latin'], weight: ['400', '500', '600', '700'], variable: '--font-bn' });

export const metadata: Metadata = {
  title: { default: 'শিক্ষাঘর', template: '%s · শিক্ষাঘর' },
  description: 'স্কুল, মাদ্রাসা, কলেজ ও কোচিংয়ের জন্য শিক্ষা ব্যবস্থাপনা সফটওয়্যার',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" className={hind.variable}>
      <body>{children}</body>
    </html>
  );
}
