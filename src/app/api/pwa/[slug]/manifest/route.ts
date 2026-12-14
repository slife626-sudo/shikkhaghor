import { appShortName, getConfig } from '@/lib/config';
import { instBase } from '@/lib/paths';
import { palette } from '@/lib/site';
import { getInstitution } from '@/lib/tenant';

/** প্রতিষ্ঠানের নিজস্ব ওয়েব-অ্যাপ manifest — নাম, রং, আইকন সব প্রতিষ্ঠানের সেটিংস থেকে */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const inst = await getInstitution(slug);
  if (!inst || inst.status === 'suspended') return new Response('Not found', { status: 404 });
  const mo = getConfig(inst.site, inst.type).mobile;
  if (!mo.pwa) return new Response('Not found', { status: 404 });
  const p = palette(inst.site.color);
  const b = instBase(slug);
  // লোগো বা রং বদলালে আইকনের ঠিকানাও বদলায়, তাই ফোন নতুন আইকন নেয়
  const v = encodeURIComponent(`${inst.logo?.id ?? 'x'}-${p.acc.slice(1)}`);
  const icon = (s: number, m = false) => ({
    src: `/api/pwa/${slug}/icon?s=${s}${m ? '&m=1' : ''}&v=${v}`, sizes: `${s}x${s}`, type: 'image/png', purpose: m ? 'maskable' : 'any',
  });
  const shortcuts = [
    { name: 'নোটিশ', url: `${b}/notices` },
    ...(inst.site.showResults !== false ? [{ name: 'ফলাফল', url: `${b}/results` }] : []),
    ...(inst.site.admissionOpen !== false ? [{ name: 'ভর্তির আবেদন', url: `${b}/apply` }] : []),
    { name: 'লগইন', url: '/login' },
  ];
  const body = {
    id: `/?app=${slug}`,
    name: inst.name,
    short_name: appShortName(inst.name, mo.shortName),
    description: inst.site.heroSubtitle?.split(/[।\n]/)[0]?.trim() || inst.name,
    lang: 'bn',
    dir: 'ltr',
    start_url: `/api/pwa/${slug}/start`,
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: p.acc,
    theme_color: p.acc,
    icons: [icon(192), icon(512), icon(512, true)],
    shortcuts,
  };
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}
