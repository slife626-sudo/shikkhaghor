import type { Metadata, Viewport } from 'next';
import { PwaInstall } from '@/components/PwaInstall';
import { appShortName, getConfig } from '@/lib/config';
import { palette } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';

/**
 * প্রতিষ্ঠানের সব পাতার ওপরের স্তর — শুধু মোবাইল-অ্যাপের জিনিস যোগ করে:
 * হোম স্ক্রিনে ইনস্টলের manifest ও আইকন, ব্রাউজারের বারের রং, আর "হোম স্ক্রিনে যোগ করুন" বার্তা।
 * অ্যাডমিন → সেটিংস → কনফিগারেশন → মোবাইল অ্যাপ থেকে বন্ধ করা যায়। পাতার চেহারায় আর কিছু বদলায় না।
 */
type P = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst) return {};
  const mo = getConfig(inst.site, inst.type).mobile;
  if (!mo.pwa) return {};
  const short = appShortName(inst.name, mo.shortName);
  return {
    manifest: `/api/pwa/${slug}/manifest`,
    applicationName: short,
    appleWebApp: { capable: true, title: short, statusBarStyle: 'default' },
    icons: { apple: `/api/pwa/${slug}/icon?s=180` },
    other: { 'mobile-web-app-capable': 'yes' },
  };
}

export async function generateViewport({ params }: P): Promise<Viewport> {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  return { themeColor: palette(inst?.site.color).acc, viewportFit: 'cover' };
}

export default async function InstitutionLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst) return <>{children}</>;
  const p = palette(inst.site.color);
  const mo = getConfig(inst.site, inst.type).mobile;
  return (
    <div style={{ display: 'contents', ['--m-acc' as string]: p.acc, ['--m-dark' as string]: p.dark, ['--m-soft' as string]: p.soft }}>
      {children}
      <PwaInstall sw={mo.pwa} prompt={mo.pwa && mo.installPrompt} name={inst.name} logo={inst.logo?.url ?? undefined} mark={inst.name.trim()[0] ?? 'শ'} />
    </div>
  );
}
